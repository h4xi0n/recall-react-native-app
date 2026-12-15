import { AurxAiAdapter, DEFAULT_TIMEOUT_MS, type FetchLike } from '../aurxAiAdapter';
import { createAiService } from '../aiServiceFactory';
import { MockAiAdapter } from '../mockAiAdapter';
import type { SSEEvent } from '../schemas';
import {
  createReadableStreamFromChunks,
  FULL_6_FRAME_SSE_CHUNKS,
} from '../__fixtures__/sseFixtures';
import { TEST_AURX_KEY, TEST_SSN } from '../__fixtures__/securityFixtures';

function makeJsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    body: null,
  } as unknown as Response;
}

function makeStreamResponse(chunks: readonly string[], status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    body: createReadableStreamFromChunks(chunks),
  } as unknown as Response;
}

describe('AurxAiAdapter & aiServiceFactory (Test #9)', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends X-Aurx-Auth-Token, Bearer, and X-Aurx-Org-Id headers on health check and validates Zod schema', async () => {
    const fetchMock = jest.fn<ReturnType<FetchLike>, Parameters<FetchLike>>(
      async () =>
        makeJsonResponse({
          ok: true,
          provider: 'anthropic',
          indexedDocs: 12,
          indexedChunks: 48,
        }),
    );

    const adapter = new AurxAiAdapter({
      baseUrl: 'https://api.aurx.example/',
      authToken: TEST_AURX_KEY,
      orgId: 'org-recall',
      projectId: 'proj-mobile',
      fetchImpl: fetchMock,
    });

    const health = await adapter.checkHealth();
    expect(health).toEqual({
      ok: true,
      provider: 'anthropic',
      indexedDocs: 12,
      indexedChunks: 48,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.aurx.example/api/v1/health',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          'X-Aurx-Auth-Token': TEST_AURX_KEY,
          Authorization: `Bearer ${TEST_AURX_KEY}`,
          'X-Aurx-Org-Id': 'org-recall',
        }),
      }),
    );
  });

  it('caps history to <= 20 turns, defaults topK=8 and minScore=0.65, redacts PII, and streams SSE events', async () => {
    const fetchMock = jest.fn<ReturnType<FetchLike>, Parameters<FetchLike>>(
      async () => makeStreamResponse(FULL_6_FRAME_SSE_CHUNKS),
    );

    const adapter = new AurxAiAdapter({
      baseUrl: 'https://api.aurx.example',
      authToken: TEST_AURX_KEY,
      orgId: 'org-1',
      fetchImpl: fetchMock,
    });

    const longHistory = Array.from({ length: 25 }, (_, i) => ({
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `Turn ${i + 1}`,
    }));

    const events: SSEEvent[] = [];
    for await (const ev of adapter.streamChat({
      sessionId: '11111111-1111-4111-8111-111111111111',
      message: `Check receipt for SSN ${TEST_SSN}`,
      history: longHistory,
    })) {
      events.push(ev);
    }

    expect(events.map((e) => e.type)).toEqual([
      'step',
      'step',
      'step',
      'token',
      'token',
      'citations',
      'done',
    ]);

    const [, init] = fetchMock.mock.calls[0]!;
    const sentBody = JSON.parse(init?.body as string) as {
      history: Array<{ content: string }>;
      message: string;
      topK: number;
      minScore: number;
      organizationId: string;
    };

    expect(sentBody.history).toHaveLength(20);
    expect(sentBody.history[0]?.content).toBe('Turn 6');
    expect(sentBody.history[19]?.content).toBe('Turn 25');
    expect(sentBody.topK).toBe(8);
    expect(sentBody.minScore).toBe(0.65);
    expect(sentBody.organizationId).toBe('org-1');
    expect(sentBody.message).not.toContain(TEST_SSN);
    expect(sentBody.message).toContain('[REDACTED_SSN]');
  });

  it('aborts after 15,000 ms timeout via AbortController', async () => {
    jest.useFakeTimers();

    const fetchMock = jest.fn<ReturnType<FetchLike>, Parameters<FetchLike>>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('Aborted by timeout');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    );

    const adapter = new AurxAiAdapter({
      baseUrl: 'https://api.aurx.example',
      authToken: TEST_AURX_KEY,
      fetchImpl: fetchMock,
    });

    const streamPromise = (async () => {
      for await (const _ev of adapter.streamChat({
        sessionId: '11111111-1111-4111-8111-111111111111',
        message: 'Hello',
      })) {
        // unreachable
      }
    })();

    const rejectionExpectation = expect(streamPromise).rejects.toMatchObject({
      name: 'AbortError',
    });

    await jest.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS);
    await rejectionExpectation;
  });

  it('redacts PII before uploading documents and supports deleteDocument', async () => {
    const fetchMock = jest
      .fn<ReturnType<FetchLike>, Parameters<FetchLike>>()
      .mockResolvedValueOnce(
        makeJsonResponse({
          id: 'doc-999',
          filename: 'memory-1.md',
          status: 'indexed',
        }),
      )
      .mockResolvedValueOnce(makeJsonResponse({}, 204));

    const adapter = new AurxAiAdapter({
      baseUrl: 'https://api.aurx.example',
      authToken: TEST_AURX_KEY,
      fetchImpl: fetchMock,
    });

    const uploadResult = await adapter.uploadDocument({
      filename: 'memory-1.md',
      content: `My SSN is ${TEST_SSN}`,
    });
    expect(uploadResult.id).toBe('doc-999');

    const uploadBody = JSON.parse(fetchMock.mock.calls[0]![1]?.body as string) as {
      content: string;
      visibility: string;
    };
    expect(uploadBody.content).toBe('My SSN is [REDACTED_SSN]');
    expect(uploadBody.visibility).toBe('private');

    await expect(adapter.deleteDocument('doc-999')).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[1]![0]).toBe(
      'https://api.aurx.example/api/v1/documents/doc-999',
    );
    expect(fetchMock.mock.calls[1]![1]?.method).toBe('DELETE');
  });

  it('aiServiceFactory switches between AurxAiAdapter and MockAiAdapter', () => {
    const aurxService = createAiService({
      mode: 'aurx',
      baseUrl: 'https://api.aurx.example',
      authToken: TEST_AURX_KEY,
    });
    expect(aurxService).toBeInstanceOf(AurxAiAdapter);
    expect(aurxService.mode).toBe('aurx');

    const mockService = createAiService({ mode: 'mock' });
    expect(mockService).toBeInstanceOf(MockAiAdapter);
    expect(mockService.mode).toBe('mock');

    const fallbackMock = createAiService({ mode: 'aurx', baseUrl: '' });
    expect(fallbackMock).toBeInstanceOf(MockAiAdapter);
  });
});
