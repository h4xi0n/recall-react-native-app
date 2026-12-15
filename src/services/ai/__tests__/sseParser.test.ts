import { parseSseStream } from '../sseParser';
import type { SSEEvent } from '../types';

function createReadableStreamFromChunks(
  chunks: readonly Uint8Array[],
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

function encodeChunks(strings: readonly string[]): Uint8Array[] {
  const encoder = new TextEncoder();
  return strings.map((s) => encoder.encode(s));
}

async function collectEvents(
  stream: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): Promise<SSEEvent[]> {
  const events: SSEEvent[] = [];
  for await (const ev of parseSseStream(stream, signal)) {
    events.push(ev);
  }
  return events;
}

describe('parseSseStream', () => {
  it('parses all 6 typed SSE frames with LF and CRLF separators', async () => {
    const rawFrames = [
      ': keep-alive\n\n',
      'event: step\ndata: {"stepType":"retrieval","label":"Searching docs"}\r\n\r\n',
      'event: token\ndata: {"delta":"Hello "}\n\n',
      'event: token\ndata: {"delta":"world"}\n\n',
      'event: citations\ndata: [{"aurxDocumentId":"doc-1","epistemicTier":"verified","score":0.95,"excerpt":"Matched"}]\n\n',
      'event: retrieval_empty\ndata: {"reason":"none"}\r\n\r\n',
      'event: error\ndata: {"code":"UPSTREAM_502","message":"Bad gateway"}\n\n',
      'event: done\ndata: {}\n\n',
    ];

    const stream = createReadableStreamFromChunks(encodeChunks(rawFrames));
    const events = await collectEvents(stream);

    expect(events.map((e) => e.type)).toEqual([
      'step',
      'token',
      'token',
      'citations',
      'retrieval_empty',
      'error',
      'done',
    ]);
    expect(events[1]).toEqual({ type: 'token', data: { delta: 'Hello ' } });
    expect(events[3]).toMatchObject({
      type: 'citations',
      data: [{ aurxDocumentId: 'doc-1', epistemicTier: 'verified' }],
    });
  });

  it('handles split multi-byte UTF-8 characters and mid-JSON chunk boundaries', async () => {
    const encoder = new TextEncoder();
    const full = encoder.encode('event: token\ndata: {"delta":"Total ₹499"}\n\n');
    const rupeeIndex = full.indexOf(0xe2); // First byte of '₹' (E2 82 B9)
    expect(rupeeIndex).toBeGreaterThan(-1);

    const chunk1 = full.slice(0, rupeeIndex + 1);
    const chunk2 = full.slice(rupeeIndex + 1, rupeeIndex + 12);
    const chunk3 = full.slice(rupeeIndex + 12);

    const stream = createReadableStreamFromChunks([chunk1, chunk2, chunk3]);
    const events = await collectEvents(stream);

    expect(events).toEqual([
      { type: 'token', data: { delta: 'Total ₹499' } },
    ]);
  });

  it('emits an error event on malformed JSON without crashing the stream', async () => {
    const stream = createReadableStreamFromChunks(
      encodeChunks([
        'event: token\ndata: {broken_json}\n\n',
        'event: done\ndata: {}\n\n',
      ]),
    );

    const events = await collectEvents(stream);
    expect(events[0]?.type).toBe('error');
    expect(events[1]).toEqual({ type: 'done', data: {} });
  });

  it('stops reading when AbortSignal is aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    const stream = createReadableStreamFromChunks(
      encodeChunks(['event: token\ndata: {"delta":"ignored"}\n\n']),
    );

    const events = await collectEvents(stream, controller.signal);
    expect(events).toEqual([]);
  });
});
