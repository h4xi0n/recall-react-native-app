import type { SQLiteDatabase } from 'expo-sqlite';
import { AurxAiAdapter, type FetchLike } from './aurxAiAdapter';
import { MockAiAdapter } from './mockAiAdapter';
import type { AiServiceMode, IAiService } from './types';

export interface AiServiceFactoryConfig {
  readonly mode: AiServiceMode;
  readonly baseUrl?: string | null;
  readonly authToken?: string | null;
  readonly orgId?: string | null;
  readonly projectId?: string | null;
  readonly timeoutMs?: number;
  readonly fetchImpl?: FetchLike;
  readonly db?: SQLiteDatabase;
  readonly nowMs?: () => number;
}

/**
 * Runtime factory switching between AurxAiAdapter (cloud RAG/SSE)
 * and MockAiAdapter (offline/demo deterministic local adapter).
 */
export function createAiService(config: AiServiceFactoryConfig): IAiService {
  if (config.mode === 'aurx' && config.baseUrl && config.baseUrl.trim().length > 0) {
    return new AurxAiAdapter({
      baseUrl: config.baseUrl,
      authToken: config.authToken,
      orgId: config.orgId,
      projectId: config.projectId,
      timeoutMs: config.timeoutMs,
      fetchImpl: config.fetchImpl,
    });
  }

  return new MockAiAdapter({
    db: config.db,
    nowMs: config.nowMs,
  });
}
