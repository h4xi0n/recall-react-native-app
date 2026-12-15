import type { SQLiteDatabase } from 'expo-sqlite';
import { AurxAiAdapter } from './aurxAiAdapter';
import { MockAiAdapter } from './mockAiAdapter';
import type { IAiService } from './types';

/** Options passed to `createAiService` to select between live `aurx.ai` and mock mode. */
export interface CreateAiServiceOptions {
  readonly mode: 'aurx' | 'mock';
  readonly baseUrl?: string | null;
  readonly authToken?: string | null;
  readonly orgId?: string | null;
  readonly projectId?: string | null;
  readonly db?: SQLiteDatabase;
  readonly fetchImpl?: typeof fetch;
}

/** Instantiates `AurxAiAdapter` when `mode === 'aurx'` with a non-empty `baseUrl`, otherwise `MockAiAdapter`. */
export function createAiService(options: CreateAiServiceOptions): IAiService {
  const trimmedUrl = options.baseUrl?.trim() ?? '';
  if (options.mode === 'aurx' && trimmedUrl.length > 0) {
    return new AurxAiAdapter({
      baseUrl: trimmedUrl,
      authToken: options.authToken,
      orgId: options.orgId,
      projectId: options.projectId,
      fetchImpl: options.fetchImpl,
    });
  }

  return new MockAiAdapter({ db: options.db });
}
