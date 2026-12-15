import { fetch as expoFetch } from 'expo/fetch';
import { extractCaptureInsightsDeterministic } from './mockAiAdapter';
import {
  ChatStreamRequestSchema,
  DocumentUploadInputSchema,
  DocumentUploadResultSchema,
  HealthResponseSchema,
  type CaptureExtractionResult,
  type ChatStreamRequest,
  type DocumentUploadInput,
  type DocumentUploadResult,
  type HealthStatus,
  type SSEEvent,
} from './schemas';
import { redactPiiAndCredentials } from './securityGuardrails';
import { parseSSEStream } from './sseParser';
import { AiServiceError, type CaptureExtractionInput, type IAiService } from './types';

export const DEFAULT_TIMEOUT_MS = 15_000;
export const DEFAULT_TOP_K = 8;
export const DEFAULT_MIN_SCORE = 0.65;
export const MAX_HISTORY_TURNS = 20;

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface AurxAiAdapterConfig {
  readonly baseUrl: string;
  readonly authToken?: string | null;
  readonly orgId?: string | null;
  readonly projectId?: string | null;
  readonly timeoutMs?: number;
  readonly fetchImpl?: FetchLike;
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function createTimeoutAbortSignal(
  timeoutMs: number,
  callerSignal?: AbortSignal,
): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();

  const onCallerAbort = (): void => {
    controller.abort(callerSignal?.reason);
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort(callerSignal.reason);
      return { signal: controller.signal, cleanup: () => {} };
    }
    callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const timer = setTimeout(() => {
    const timeoutErr = new Error(`aurx.ai request timed out after ${timeoutMs} ms`);
    timeoutErr.name = 'AbortError';
    controller.abort(timeoutErr);
  }, timeoutMs);

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    },
  };
}

/**
 * Real h4xi0n/aurx.ai REST + SSE adapter using expo/fetch ReadableStream.
 */
export class AurxAiAdapter implements IAiService {
  readonly mode = 'aurx' as const;
  private readonly baseUrl: string;
  private readonly authToken?: string | null;
  private readonly orgId?: string | null;
  private readonly projectId?: string | null;
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchLike;

  constructor(config: AurxAiAdapterConfig) {
    this.baseUrl = normalizeBaseUrl(config.baseUrl);
    this.authToken = config.authToken;
    this.orgId = config.orgId;
    this.projectId = config.projectId;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = config.fetchImpl ?? (expoFetch as unknown as FetchLike);
  }

  private buildHeaders(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = {
      ...extra,
    };

    if (this.authToken && this.authToken.trim().length > 0) {
      const token = this.authToken.trim();
      headers['X-Aurx-Auth-Token'] = token;
      headers.Authorization = `Bearer ${token}`;
    }

    if (this.orgId && this.orgId.trim().length > 0) {
      headers['X-Aurx-Org-Id'] = this.orgId.trim();
    }

    return headers;
  }

  async checkHealth(signal?: AbortSignal): Promise<HealthStatus> {
    const { signal: combinedSignal, cleanup } = createTimeoutAbortSignal(
      this.timeoutMs,
      signal,
    );

    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/v1/health`, {
        method: 'GET',
        headers: this.buildHeaders(),
        signal: combinedSignal,
      });

      if (!response.ok) {
        throw new AiServiceError(`Health check failed with HTTP ${response.status}`, {
          code: `HTTP_${response.status}`,
          status: response.status,
          recoverable: response.status >= 500 || response.status === 429,
        });
      }

      const json: unknown = await response.json();
      return HealthResponseSchema.parse(json);
    } finally {
      cleanup();
    }
  }

  async *streamChat(
    req: ChatStreamRequest,
    signal?: AbortSignal,
  ): AsyncIterable<SSEEvent> {
    const trimmedHistory = req.history
      ? req.history.slice(-MAX_HISTORY_TURNS).map((turn) => ({
          role: turn.role,
          content: redactPiiAndCredentials(turn.content),
        }))
      : undefined;

    const payload = ChatStreamRequestSchema.parse({
      ...req,
      message: redactPiiAndCredentials(req.message),
      history: trimmedHistory,
      topK: req.topK ?? DEFAULT_TOP_K,
      minScore: req.minScore ?? DEFAULT_MIN_SCORE,
      organizationId: req.organizationId ?? this.orgId ?? undefined,
      projectId: req.projectId ?? this.projectId ?? undefined,
    });

    const { signal: combinedSignal, cleanup } = createTimeoutAbortSignal(
      this.timeoutMs,
      signal,
    );

    try {
      const response = await this.fetchImpl(
        `${this.baseUrl}/api/v1/chat/stream`,
        {
          method: 'POST',
          headers: this.buildHeaders({
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          }),
          body: JSON.stringify(payload),
          signal: combinedSignal,
        },
      );

      if (!response.ok) {
        throw new AiServiceError(
          `Chat stream request failed with HTTP ${response.status}`,
          {
            code: `HTTP_${response.status}`,
            status: response.status,
            recoverable: response.status >= 500 || response.status === 429,
          },
        );
      }

      if (!response.body) {
        throw new AiServiceError('Chat stream response body is empty.', {
          code: 'EMPTY_STREAM_BODY',
          recoverable: true,
        });
      }

      for await (const event of parseSSEStream(response.body, combinedSignal)) {
        yield event;
      }
    } finally {
      cleanup();
    }
  }

  async uploadDocument(
    doc: DocumentUploadInput,
    signal?: AbortSignal,
  ): Promise<DocumentUploadResult> {
    const validatedInput = DocumentUploadInputSchema.parse({
      ...doc,
      content: redactPiiAndCredentials(doc.content),
      organizationId: doc.organizationId ?? this.orgId ?? undefined,
      projectId: doc.projectId ?? this.projectId ?? undefined,
    });

    const { signal: combinedSignal, cleanup } = createTimeoutAbortSignal(
      this.timeoutMs,
      signal,
    );

    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/v1/documents`, {
        method: 'POST',
        headers: this.buildHeaders({
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify(validatedInput),
        signal: combinedSignal,
      });

      if (!response.ok) {
        throw new AiServiceError(
          `Document upload failed with HTTP ${response.status}`,
          {
            code: `HTTP_${response.status}`,
            status: response.status,
            recoverable: response.status >= 500 || response.status === 429,
          },
        );
      }

      const json: unknown = await response.json();
      return DocumentUploadResultSchema.parse(json);
    } finally {
      cleanup();
    }
  }

  async deleteDocument(documentId: string, signal?: AbortSignal): Promise<void> {
    const { signal: combinedSignal, cleanup } = createTimeoutAbortSignal(
      this.timeoutMs,
      signal,
    );

    try {
      const response = await this.fetchImpl(
        `${this.baseUrl}/api/v1/documents/${encodeURIComponent(documentId)}`,
        {
          method: 'DELETE',
          headers: this.buildHeaders(),
          signal: combinedSignal,
        },
      );

      if (!response.ok && response.status !== 204) {
        throw new AiServiceError(
          `Document delete failed with HTTP ${response.status}`,
          {
            code: `HTTP_${response.status}`,
            status: response.status,
            recoverable: response.status >= 500 || response.status === 429,
          },
        );
      }
    } finally {
      cleanup();
    }
  }

  async extractCaptureInsights(
    input: CaptureExtractionInput,
  ): Promise<CaptureExtractionResult> {
    return extractCaptureInsightsDeterministic(input);
  }
}
