import {
  SseCitationsPayloadSchema,
  SseDonePayloadSchema,
  SseErrorPayloadSchema,
  SseRetrievalEmptyPayloadSchema,
  SseStepPayloadSchema,
  SseTokenPayloadSchema,
} from './schemas';
import type { SSEEvent } from './types';

function parseFrame(rawFrame: string): SSEEvent | null {
  const lines = rawFrame.split(/\r?\n/);
  let eventName = 'message';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.length === 0 || line.startsWith(':')) {
      continue;
    }
    const colonIdx = line.indexOf(':');
    const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
    let value = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    if (field === 'event') {
      eventName = value.trim();
    } else if (field === 'data') {
      dataLines.push(value);
    }
  }

  if (dataLines.length === 0 && eventName !== 'done') {
    return null;
  }

  const rawData = dataLines.join('\n').trim();
  let parsedJson: unknown = {};
  if (rawData.length > 0) {
    try {
      parsedJson = JSON.parse(rawData);
    } catch {
      return {
        type: 'error',
        data: {
          code: 'MALFORMED_SSE_JSON',
          message: `Malformed JSON payload for SSE event "${eventName}".`,
        },
      };
    }
  }

  switch (eventName) {
    case 'step': {
      const res = SseStepPayloadSchema.safeParse(parsedJson);
      return res.success ? { type: 'step', data: res.data } : null;
    }
    case 'token': {
      const res = SseTokenPayloadSchema.safeParse(parsedJson);
      return res.success ? { type: 'token', data: res.data } : null;
    }
    case 'citations': {
      const res = SseCitationsPayloadSchema.safeParse(parsedJson);
      return res.success ? { type: 'citations', data: res.data } : null;
    }
    case 'retrieval_empty': {
      const res = SseRetrievalEmptyPayloadSchema.safeParse(parsedJson);
      return res.success ? { type: 'retrieval_empty', data: res.data } : null;
    }
    case 'error': {
      const res = SseErrorPayloadSchema.safeParse(parsedJson);
      return res.success ? { type: 'error', data: res.data } : null;
    }
    case 'done': {
      const res = SseDonePayloadSchema.safeParse(parsedJson);
      return res.success ? { type: 'done', data: res.data } : { type: 'done', data: {} };
    }
    default:
      return null;
  }
}

/**
 * Parses an `expo/fetch` `ReadableStream<Uint8Array>` of SSE frames into typed `SSEEvent` items.
 * Cancels the underlying stream reader when `signal` aborts and emits an error event on malformed JSON.
 */
export async function* parseSseStream(
  stream: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): AsyncGenerator<SSEEvent, void, unknown> {
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const onAbort = () => {
    void reader.cancel().catch(() => undefined);
  };
  if (signal) {
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    while (true) {
      if (signal?.aborted) {
        return;
      }

      const { value, done } = await reader.read();
      if (done) {
        break;
      }

      if (value) {
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() ?? '';

        for (const frame of parts) {
          if (signal?.aborted) {
            return;
          }
          const parsed = parseFrame(frame);
          if (parsed) {
            yield parsed;
          }
        }
      }
    }

    buffer += decoder.decode();
    if (buffer.trim().length > 0 && !signal?.aborted) {
      const trailing = parseFrame(buffer);
      if (trailing) {
        yield trailing;
      }
    }
  } finally {
    if (signal) {
      signal.removeEventListener('abort', onAbort);
    }
    reader.releaseLock();
  }
}
