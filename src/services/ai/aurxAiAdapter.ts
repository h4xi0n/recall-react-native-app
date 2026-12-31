import { MockAiAdapter } from './mockAiAdapter';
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
} from './schemas';
import { redactPiiAndCredentials, wrapUntrustedDocument } from './securityGuardrails';
import { parseSseStream } from './sseParser';
import type { CaptureExtractionInput, IAiService, SSEEvent } from './types';

/** Default per-request network timeout for `aurx.ai` HTTP and SSE calls. */
export const DEFAULT_AURX_TIMEOUT_MS = 15_000;

/** Configuration options for `AurxAiAdapter`. */
export interface AurxAiAdapterOptions {
  readonly baseUrl: string;
  readonly authToken?: string | null;
  readonly orgId?: string | null;
  readonly projectId?: string | null;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

function mergeAbortSignals(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timerId = setTimeout(() => {
    controller.abort(new Error(`aurx.ai request timed out after ${timeoutMs} ms`));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timerId);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

/**
 * Live `aurx.ai` transport adapter implementing `IAiService` with `AbortSignal` timeouts,
 * Zod response validation, and pre-flight PII/credential redaction.
 */
export class AurxAiAdapter implements IAiService {
  readonly mode = 'aurx' as const;
  private readonly baseUrl: string;
  private readonly authToken: string | null;
  private readonly orgId: string | null;
  private readonly projectId: string | null;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly extractionFallback: MockAiAdapter;

  constructor(options: AurxAiAdapterOptions) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.authToken = options.authToken?.trim() || null;
    this.orgId = options.orgId?.trim() || null;
    this.projectId = options.projectId?.trim() || null;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_AURX_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.extractionFallback = new MockAiAdapter();
  }

  private buildHeaders(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...extra,
    };

    if (this.authToken) {
      headers['X-Aurx-Auth-Token'] = this.authToken;
      headers.Authorization = `Bearer ${this.authToken}`;
    }
    if (this.orgId) {
      headers['X-Aurx-Org-Id'] = this.orgId;
    }
    return headers;
  }

  async checkHealth(signal?: AbortSignal): Promise<HealthStatus> {
    const { signal: mergedSignal, cleanup } = mergeAbortSignals(signal, this.timeoutMs);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/v1/health`, {
        method: 'GET',
        headers: this.buildHeaders(),
        signal: mergedSignal,
      });

      if (!response.ok) {
        throw new Error(`aurx.ai health check failed with HTTP ${response.status}`);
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
    const validated = ChatStreamRequestSchema.parse({
      ...req,
      history: req.history?.slice(-20),
      topK: req.topK ?? 8,
      minScore: req.minScore ?? 0.65,
      organizationId: req.organizationId ?? this.orgId ?? undefined,
      projectId: req.projectId ?? this.projectId ?? undefined,
    });

    const sanitizedPayload: ChatStreamRequest = {
      ...validated,
      message: redactPiiAndCredentials(validated.message).redacted,
      history: validated.history?.map((turn) => ({
        role: turn.role,
        content: redactPiiAndCredentials(turn.content).redacted,
      })),
    };

    const { signal: mergedSignal, cleanup } = mergeAbortSignals(signal, this.timeoutMs);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/v1/chat/stream`, {
        method: 'POST',
        headers: this.buildHeaders({ Accept: 'text/event-stream' }),
        body: JSON.stringify(sanitizedPayload),
        signal: mergedSignal,
      });

      if (!response.ok) {
        throw new Error(`aurx.ai chat stream failed with HTTP ${response.status}`);
      }

      if (!response.body) {
        throw new Error('aurx.ai chat stream response body is empty');
      }

      for await (const event of parseSseStream(response.body, mergedSignal)) {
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
    const validated = DocumentUploadInputSchema.parse(doc);
    const { wrapped } = wrapUntrustedDocument(validated.content);

    const { signal: mergedSignal, cleanup } = mergeAbortSignals(signal, this.timeoutMs);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/v1/documents`, {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify({
          ...validated,
          content: wrapped,
          projectId: validated.projectId ?? this.projectId ?? undefined,
        }),
        signal: mergedSignal,
      });

      if (!response.ok) {
        throw new Error(`aurx.ai document upload failed with HTTP ${response.status}`);
      }

      const json: unknown = await response.json();
      return DocumentUploadResultSchema.parse(json);
    } finally {
      cleanup();
    }
  }

  async deleteDocument(documentId: string, signal?: AbortSignal): Promise<void> {
    const { signal: mergedSignal, cleanup } = mergeAbortSignals(signal, this.timeoutMs);
    try {
      const response = await this.fetchImpl(
        `${this.baseUrl}/api/v1/documents/${encodeURIComponent(documentId)}`,
        {
          method: 'DELETE',
          headers: this.buildHeaders(),
          signal: mergedSignal,
        },
      );

      if (!response.ok && response.status !== 204) {
        throw new Error(`aurx.ai document delete failed with HTTP ${response.status}`);
      }
    } finally {
      cleanup();
    }
  }

  async extractCaptureInsights(
    input: CaptureExtractionInput,
  ): Promise<CaptureExtractionResult> {
    return this.extractionFallback.extractCaptureInsights(input);
  }
}
