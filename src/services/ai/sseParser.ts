import { SSEEventSchema, type SSEEvent } from './schemas';

function createAbortError(): Error {
  const err = new Error('The SSE stream was aborted.');
  err.name = 'AbortError';
  return err;
}

/**
 * Parses a single raw SSE frame (lines between blank-line delimiters) into a validated SSEEvent.
 * Returns null for comment-only frames, empty frames, or malformed/unrecognized payloads.
 */
export function parseSSEFrame(rawFrame: string): SSEEvent | null {
  const trimmed = rawFrame.trim();
  if (!trimmed) {
    return null;
  }

  const lines = rawFrame.split(/\r?\n/);
  let eventType: string | null = null;
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.length === 0 || line.startsWith(':')) {
      continue;
    }

    const colonIndex = line.indexOf(':');
    const field = colonIndex === -1 ? line : line.slice(0, colonIndex);
    let value = colonIndex === -1 ? '' : line.slice(colonIndex + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    if (field === 'event') {
      eventType = value.trim();
    } else if (field === 'data') {
      dataLines.push(value);
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  const rawData = dataLines.join('\n').trim();
  if (!rawData) {
    return null;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawData);
  } catch {
    return null;
  }

  let candidate: unknown;
  if (eventType !== null && eventType.length > 0) {
    candidate = { type: eventType, data: parsedJson };
  } else if (
    typeof parsedJson === 'object' &&
    parsedJson !== null &&
    'type' in parsedJson
  ) {
    const obj = parsedJson as { type: unknown; data?: unknown };
    candidate =
      'data' in obj ? { type: obj.type, data: obj.data } : parsedJson;
  } else {
    return null;
  }

  const validated = SSEEventSchema.safeParse(candidate);
  return validated.success ? validated.data : null;
}

/**
 * Normalizes \r\n to \n while preserving a lone trailing \r so a \r\n split
 * across two chunks is joined cleanly on the next chunk.
 */
function normalizeCrlfPreservingTrailingCr(input: string): {
  normalized: string;
  trailingCr: string;
} {
  const hasTrailingCr = input.endsWith('\r');
  const body = hasTrailingCr ? input.slice(0, -1) : input;
  return {
    normalized: body.replace(/\r\n/g, '\n').replace(/\r/g, '\n'),
    trailingCr: hasTrailingCr ? '\r' : '',
  };
}

/**
 * Incrementally parses a ReadableStream<Uint8Array> of Server-Sent Events into typed SSEEvents.
 * Handles \r\n\r\n and \n\n delimiters, chunk splits mid-UTF-8/JSON, and AbortSignal cancellation.
 */
export async function* parseSSEStream(
  stream: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): AsyncIterable<SSEEvent> {
  if (signal?.aborted) {
    throw createAbortError();
  }

  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const onAbort = (): void => {
    void reader.cancel().catch(() => {});
  };

  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    while (true) {
      if (signal?.aborted) {
        throw createAbortError();
      }

      const { value, done } = await reader.read();

      if (signal?.aborted) {
        throw createAbortError();
      }

      if (done) {
        const tail = decoder.decode();
        if (tail.length > 0) {
          buffer += tail;
        }
        const finalNormalized = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        const remainingFrames = finalNormalized.split('\n\n');
        for (const frame of remainingFrames) {
          const parsed = parseSSEFrame(frame);
          if (parsed !== null) {
            yield parsed;
          }
        }
        break;
      }

      if (value && value.byteLength > 0) {
        const decodedChunk = decoder.decode(value, { stream: true });
        const { normalized, trailingCr } = normalizeCrlfPreservingTrailingCr(
          buffer + decodedChunk,
        );
        buffer = normalized;

        let boundaryIndex = buffer.indexOf('\n\n');
        while (boundaryIndex !== -1) {
          const rawFrame = buffer.slice(0, boundaryIndex);
          buffer = buffer.slice(boundaryIndex + 2);
          const parsed = parseSSEFrame(rawFrame);
          if (parsed !== null) {
            yield parsed;
          }
          boundaryIndex = buffer.indexOf('\n\n');
        }

        if (trailingCr.length > 0) {
          buffer += trailingCr;
        }
      }
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
    reader.releaseLock();
  }
}
