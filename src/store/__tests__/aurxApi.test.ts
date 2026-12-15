import { clearCredentials, setCredentials } from '@services/storage/secureCredentials';
import { createAppStore } from '@store/index';
import { aurxApi } from '@store/api/aurxApi';

describe('aurxApi RTK Query slice', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    jest.useFakeTimers();
    await clearCredentials();
  });

  afterEach(() => {
    jest.useRealTimers();
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('returns CUSTOM_ERROR when aurx.ai baseUrl is not configured', async () => {
    const store = createAppStore();
    const action = await store.dispatch(aurxApi.endpoints.checkHealth.initiate());

    expect(action.isError).toBe(true);
    expect(action.error).toMatchObject({
      status: 'CUSTOM_ERROR',
      error: 'aurx.ai Base URL is not configured.',
    });
    store.dispatch(aurxApi.util.resetApiState());
  });

  it('sends X-Aurx-Auth-Token, Bearer, and X-Aurx-Org-Id headers on GET /api/v1/health', async () => {
    await setCredentials({
      baseUrl: 'https://aurx.example.com/',
      authToken: 'aurx_live_secret123',
      orgId: 'org_abc',
      projectId: 'proj_123',
    });

    const mockFetch = jest.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          ok: true,
          provider: 'openai',
          indexedDocs: 12,
          indexedChunks: 48,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const store = createAppStore();
    const result = await store.dispatch(aurxApi.endpoints.checkHealth.initiate());

    expect(result.isSuccess).toBe(true);
    expect(result.data).toEqual({
      ok: true,
      provider: 'openai',
      indexedDocs: 12,
      indexedChunks: 48,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [requestArg] = mockFetch.mock.calls[0] ?? [];
    const req = requestArg as Request;
    expect(req.url).toBe('https://aurx.example.com/api/v1/health');
    expect(req.headers.get('X-Aurx-Auth-Token')).toBe('aurx_live_secret123');
    expect(req.headers.get('Authorization')).toBe('Bearer aurx_live_secret123');
    expect(req.headers.get('X-Aurx-Org-Id')).toBe('org_abc');
    store.dispatch(aurxApi.util.resetApiState());
  });

  it('redacts PII on POST /api/v1/documents and supports GET & DELETE /api/v1/documents', async () => {
    await setCredentials({
      baseUrl: 'https://aurx.example.com',
      authToken: 'aurx_live_token999',
    });

    const capturedBodies: string[] = [];
    const mockFetch = jest.fn(async (input: RequestInfo | URL) => {
      const req = input as Request;
      if (req.method === 'POST') {
        capturedBodies.push(await req.clone().text());
        return new Response(
          JSON.stringify({ id: 'doc-42', filename: 'note.txt', status: 'indexed' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (req.method === 'GET') {
        return new Response(
          JSON.stringify([{ id: 'doc-42', filename: 'note.txt', status: 'indexed' }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (req.method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const store = createAppStore();

    const uploadRes = await store.dispatch(
      aurxApi.endpoints.uploadDocument.initiate({
        filename: 'note.txt',
        content: 'My SSN is 123-45-6789 and key is aurx_live_abc123456',
      }),
    );
    expect('data' in uploadRes && uploadRes.data?.id).toBe('doc-42');
    expect(capturedBodies[0]).not.toContain('123-45-6789');
    expect(capturedBodies[0]).not.toContain('aurx_live_abc123456');

    const listRes = await store.dispatch(aurxApi.endpoints.listDocuments.initiate());
    expect(listRes.isSuccess).toBe(true);
    expect(listRes.data).toHaveLength(1);

    const deleteRes = await store.dispatch(
      aurxApi.endpoints.deleteDocument.initiate('doc-42'),
    );
    expect('error' in deleteRes).toBe(false);
    store.dispatch(aurxApi.util.resetApiState());
  });
});
