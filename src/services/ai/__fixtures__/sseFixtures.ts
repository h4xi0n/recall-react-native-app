export function createReadableStreamFromChunks(
  chunks: readonly string[],
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return createReadableStreamFromUint8Arrays(
    chunks.map((chunk) => encoder.encode(chunk)),
  );
}

export function createReadableStreamFromUint8Arrays(
  chunks: readonly Uint8Array[],
): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(chunks[index]!);
        index += 1;
      } else {
        controller.close();
      }
    },
  });
}

export const FULL_6_FRAME_SSE_CHUNKS: readonly string[] = [
  ': keep-alive\n\n',
  'event: step\ndata: {"stepType":"retrieval","label":"Searching indexed memories"}\n\n',
  'event: step\ndata: {"stepType":"tool","label":"retrieve_knowledge","detail":{"topK":8}}\n\n',
  'event: step\ndata: {"stepType":"synthesis","label":"Composing grounded answer"}\n\n',
  'event: token\ndata: {"delta":"You spent "}\n\n',
  'event: token\ndata: {"delta":"$12.54 at Blue Bottle."}\n\n',
  'event: citations\ndata: [{"aurxDocumentId":"doc-1","epistemicTier":"verified","score":0.94,"filePath":"memory-1.md","startLine":1,"endLine":6,"excerpt":"TOTAL $12.54"},{"aurxDocumentId":"doc-2","epistemicTier":"evidence_backed","score":0.78,"excerpt":"Latte Oat $6.50"},{"epistemicTier":"inference","excerpt":"Combined coffee total"},{"epistemicTier":"unknown","excerpt":"Offline match"}]\n\n',
  'event: done\ndata: {}\n\n',
];

export const RETRIEVAL_EMPTY_AND_ERROR_CHUNKS: readonly string[] = [
  'event: step\r\ndata: {"stepType":"retrieval","label":"Searching"}\r\n\r\n',
  'event: retrieval_empty\r\ndata: {"reason":"no_chunks_above_min_score"}\r\n\r\n',
  'event: token\r\ndata: {"delta":"Partial response "}\r\n\r\n',
  'event: error\r\ndata: {"code":"UPSTREAM_502","message":"Upstream model gateway error"}\r\n\r\n',
];
