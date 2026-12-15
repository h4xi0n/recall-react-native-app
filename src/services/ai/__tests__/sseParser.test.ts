import { parseSSEFrame, parseSSEStream } from '../sseParser';
import type { SSEEvent } from '../schemas';
import {
  createReadableStreamFromChunks,
  createReadableStreamFromUint8Arrays,
  FULL_6_FRAME_SSE_CHUNKS,
  RETRIEVAL_EMPTY_AND_ERROR_CHUNKS,
} from '../__fixtures__/sseFixtures';

async function collectEvents(stream: ReadableStream<Uint8Array>, signal?: AbortSignal): Promise<SSEEvent[]> {
  const events: SSEEvent[] = [];
  for await (const event of parseSSEStream(stream, signal)) {
    events.push(event);
  }
  return events;
}

describe('sseParser (Test #8)', () => {
  it('parses all 6 typed SSE frames (step, token, citations, retrieval_empty, error, done)', async () => {
    const happyEvents = await collectEvents(
      createReadableStreamFromChunks(FULL_6_FRAME_SSE_CHUNKS),
    );
    expect(happyEvents.map((e) => e.type)).toEqual([
      'step',
      'step',
      'step',
      'token',
      'token',
      'citations',
      'done',
    ]);

    const citationsEvent = happyEvents.find((e) => e.type === 'citations');
    expect(citationsEvent?.type).toBe('citations');
    if (citationsEvent?.type === 'citations') {
      expect(citationsEvent.data).toHaveLength(4);
      expect(citationsEvent.data.map((c) => c.epistemicTier)).toEqual([
        'verified',
        'evidence_backed',
        'inference',
        'unknown',
      ]);
    }

    const fallbackEvents = await collectEvents(
      createReadableStreamFromChunks(RETRIEVAL_EMPTY_AND_ERROR_CHUNKS),
    );
    expect(fallbackEvents.map((e) => e.type)).toEqual([
      'step',
      'retrieval_empty',
      'token',
      'error',
    ]);
    expect(fallbackEvents[1]).toEqual({
      type: 'retrieval_empty',
      data: { reason: 'no_chunks_above_min_score' },
    });
    expect(fallbackEvents[3]).toEqual({
      type: 'error',
      data: { code: 'UPSTREAM_502', message: 'Upstream model gateway error' },
    });
  });

  it('handles \\r\\n\\r\\n split across chunks, mid-JSON splits, and mid-UTF-8 multi-byte character splits', async () => {
    const encoder = new TextEncoder();
    const rawPayload =
      'event: token\r\ndata: {"delta":"Total ₹499.00 ☕"}\r\n\r\n' +
      'event: done\r\ndata: {}\r\n\r\n';
    const bytes = encoder.encode(rawPayload);

    // Find the ₹ (E2 82 B9) multi-byte UTF-8 sequence and split right inside it
    const rupeeByteIndex = bytes.findIndex((b) => b === 0xe2);
    expect(rupeeByteIndex).toBeGreaterThan(0);

    // Also split inside \r\n\r\n
    const crlfBoundary = rawPayload.indexOf('\r\n\r\n');
    const chunk1 = bytes.slice(0, rupeeByteIndex + 1);
    const chunk2 = bytes.slice(rupeeByteIndex + 1, crlfBoundary + 1);
    const chunk3 = bytes.slice(crlfBoundary + 1, crlfBoundary + 3);
    const chunk4 = bytes.slice(crlfBoundary + 3);

    const events = await collectEvents(
      createReadableStreamFromUint8Arrays([chunk1, chunk2, chunk3, chunk4]),
    );

    expect(events).toEqual([
      { type: 'token', data: { delta: 'Total ₹499.00 ☕' } },
      { type: 'done', data: {} },
    ]);
  });

  it('ignores comment lines, skips malformed JSON frames, and flushes trailing buffer on close', async () => {
    const stream = createReadableStreamFromChunks([
      ': ping\n\n',
      'event: token\ndata: {bad json\n\n',
      'event: token\ndata: {"delta":"ok"}', // no trailing \n\n before EOF
    ]);

    const events = await collectEvents(stream);
    expect(events).toEqual([{ type: 'token', data: { delta: 'ok' } }]);
    expect(parseSSEFrame(': comment only')).toBeNull();
  });

  it('stops and throws AbortError when AbortSignal cancels mid-stream', async () => {
    const controller = new AbortController();
    const encoder = new TextEncoder();

    const stream = new ReadableStream<Uint8Array>({
      start(ctrl) {
        ctrl.enqueue(encoder.encode('event: token\ndata: {"delta":"first"}\n\n'));
      },
    });

    const received: SSEEvent[] = [];
    await expect(
      (async () => {
        for await (const event of parseSSEStream(stream, controller.signal)) {
          received.push(event);
          controller.abort();
        }
      })(),
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(received).toEqual([{ type: 'token', data: { delta: 'first' } }]);
  });
});
