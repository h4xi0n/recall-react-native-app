import { and, desc, eq, or } from 'drizzle-orm';
import type { SQLiteDatabase } from 'expo-sqlite';
import { generateUuidV4 } from '@core/utils/uuid';
import { getDrizzleDb } from '../client';
import {
  memories,
  memoryLinks,
  type MemoryLinkRow,
  type MemoryRow,
} from '../schema';

export type MemoryCategory =
  | 'note'
  | 'expense'
  | 'reminder'
  | 'event'
  | 'document'
  | 'voice';

export type MemoryRelationType =
  | 'related_to'
  | 'follow_up_of'
  | 'mentions'
  | 'duplicate_of';

export interface CreateMemoryInput {
  readonly id?: string;
  readonly captureId?: string | null;
  readonly title: string;
  readonly summary: string;
  readonly body: string;
  readonly category?: MemoryCategory;
  readonly tags?: readonly string[];
  readonly sourceLabel?: string | null;
  readonly isPinned?: boolean;
  readonly isArchived?: boolean;
  readonly aurxDocumentId?: string | null;
  readonly nowMs?: number;
}

export interface UpdateMemoryInput {
  readonly title?: string;
  readonly summary?: string;
  readonly body?: string;
  readonly category?: MemoryCategory;
  readonly tags?: readonly string[];
  readonly sourceLabel?: string | null;
  readonly isPinned?: boolean;
  readonly isArchived?: boolean;
  readonly aurxDocumentId?: string | null;
  readonly nowMs?: number;
}

export interface MemorySearchResult {
  readonly memory: MemoryRow;
  readonly rank: number;
}

export interface RelatedMemoryResult {
  readonly link: MemoryLinkRow;
  readonly memory: MemoryRow;
  readonly direction: 'outgoing' | 'incoming';
}

interface RawMemoryWithRankRow {
  id: string;
  capture_id: string | null;
  title: string;
  summary: string;
  body: string;
  category: string;
  tags_json: string;
  source_label: string | null;
  is_pinned: number;
  is_archived: number;
  aurx_document_id: string | null;
  created_at: number;
  updated_at: number;
  rank: number;
}

function mapRawMemoryRow(raw: RawMemoryWithRankRow): MemoryRow {
  return {
    id: raw.id,
    captureId: raw.capture_id,
    title: raw.title,
    summary: raw.summary,
    body: raw.body,
    category: raw.category,
    tagsJson: raw.tags_json,
    sourceLabel: raw.source_label,
    isPinned: raw.is_pinned,
    isArchived: raw.is_archived,
    aurxDocumentId: raw.aurx_document_id,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
  };
}

export function sanitizeFtsQuery(rawQuery: string): string {
  const tokens = rawQuery
    .trim()
    .match(/[\p{L}\p{N}_]+/gu);
  if (!tokens || tokens.length === 0) {
    return '';
  }
  return tokens.join(' ');
}

export async function createMemory(
  sqlite: SQLiteDatabase,
  input: CreateMemoryInput,
): Promise<MemoryRow> {
  const now = input.nowMs ?? Date.now();
  const id = input.id ?? generateUuidV4();
  const tagsJson = JSON.stringify(input.tags ?? []);

  const row: MemoryRow = {
    id,
    captureId: input.captureId ?? null,
    title: input.title,
    summary: input.summary,
    body: input.body,
    category: input.category ?? 'note',
    tagsJson,
    sourceLabel: input.sourceLabel ?? null,
    isPinned: input.isPinned ? 1 : 0,
    isArchived: input.isArchived ? 1 : 0,
    aurxDocumentId: input.aurxDocumentId ?? null,
    createdAt: now,
    updatedAt: now,
  };

  await sqlite.withTransactionAsync(async () => {
    const db = getDrizzleDb(sqlite);
    db.insert(memories).values(row).run();
    await sqlite.runAsync(
      'INSERT INTO memories_fts (memory_id, title, summary, body, tags_json) VALUES (?, ?, ?, ?, ?);',
      [row.id, row.title, row.summary, row.body, row.tagsJson],
    );
  });

  return row;
}

export function getMemoryById(
  sqlite: SQLiteDatabase,
  id: string,
): MemoryRow | null {
  const db = getDrizzleDb(sqlite);
  return db.select().from(memories).where(eq(memories.id, id)).get() ?? null;
}

export function listMemories(
  sqlite: SQLiteDatabase,
  options?: {
    category?: MemoryCategory;
    includeArchived?: boolean;
    limit?: number;
    offset?: number;
  },
): MemoryRow[] {
  const db = getDrizzleDb(sqlite);
  const limit = options?.limit ?? 50;
  const offset = options?.offset ?? 0;
  const conditions = [];

  if (!options?.includeArchived) {
    conditions.push(eq(memories.isArchived, 0));
  }
  if (options?.category) {
    conditions.push(eq(memories.category, options.category));
  }

  const baseQuery = db.select().from(memories);
  const filteredQuery =
    conditions.length > 0 ? baseQuery.where(and(...conditions)) : baseQuery;

  return filteredQuery
    .orderBy(desc(memories.isPinned), desc(memories.createdAt))
    .limit(limit)
    .offset(offset)
    .all();
}

export async function updateMemory(
  sqlite: SQLiteDatabase,
  id: string,
  patch: UpdateMemoryInput,
): Promise<MemoryRow | null> {
  const existing = getMemoryById(sqlite, id);
  if (!existing) {
    return null;
  }

  const now = patch.nowMs ?? Date.now();
  const updated: MemoryRow = {
    ...existing,
    title: patch.title ?? existing.title,
    summary: patch.summary ?? existing.summary,
    body: patch.body ?? existing.body,
    category: patch.category ?? existing.category,
    tagsJson: patch.tags !== undefined ? JSON.stringify(patch.tags) : existing.tagsJson,
    sourceLabel: patch.sourceLabel !== undefined ? patch.sourceLabel : existing.sourceLabel,
    isPinned: patch.isPinned !== undefined ? (patch.isPinned ? 1 : 0) : existing.isPinned,
    isArchived: patch.isArchived !== undefined ? (patch.isArchived ? 1 : 0) : existing.isArchived,
    aurxDocumentId:
      patch.aurxDocumentId !== undefined ? patch.aurxDocumentId : existing.aurxDocumentId,
    updatedAt: now,
  };

  await sqlite.withTransactionAsync(async () => {
    const db = getDrizzleDb(sqlite);
    db.update(memories).set(updated).where(eq(memories.id, id)).run();
    await sqlite.runAsync('DELETE FROM memories_fts WHERE memory_id = ?;', [id]);
    await sqlite.runAsync(
      'INSERT INTO memories_fts (memory_id, title, summary, body, tags_json) VALUES (?, ?, ?, ?, ?);',
      [updated.id, updated.title, updated.summary, updated.body, updated.tagsJson],
    );
  });

  return updated;
}

export async function archiveMemory(
  sqlite: SQLiteDatabase,
  id: string,
  isArchived = true,
  nowMs?: number,
): Promise<MemoryRow | null> {
  return updateMemory(sqlite, id, { isArchived, nowMs });
}

export async function deleteMemory(
  sqlite: SQLiteDatabase,
  id: string,
): Promise<boolean> {
  let deleted = false;
  await sqlite.withTransactionAsync(async () => {
    await sqlite.runAsync('DELETE FROM memories_fts WHERE memory_id = ?;', [id]);
    const db = getDrizzleDb(sqlite);
    const result = db.delete(memories).where(eq(memories.id, id)).run();
    deleted = result.changes > 0;
  });
  return deleted;
}

export async function searchMemoriesFts(
  sqlite: SQLiteDatabase,
  query: string,
  options?: {
    category?: MemoryCategory;
    includeArchived?: boolean;
    limit?: number;
  },
): Promise<MemorySearchResult[]> {
  const sanitized = sanitizeFtsQuery(query);
  if (!sanitized) {
    return [];
  }

  const includeArchived = options?.includeArchived ? 1 : 0;
  const category = options?.category ?? null;
  const limit = options?.limit ?? 25;

  const rows = await sqlite.getAllAsync<RawMemoryWithRankRow>(
    `SELECT m.*, bm25(memories_fts) AS rank
     FROM memories_fts
     INNER JOIN memories m ON m.id = memories_fts.memory_id
     WHERE memories_fts MATCH ?
       AND (? = 1 OR m.is_archived = 0)
       AND (? IS NULL OR m.category = ?)
     ORDER BY rank ASC, m.created_at DESC
     LIMIT ?;`,
    [sanitized, includeArchived, category, category, limit],
  );

  return rows.map((raw) => ({
    memory: mapRawMemoryRow(raw),
    rank: raw.rank,
  }));
}

export function linkMemories(
  sqlite: SQLiteDatabase,
  input: {
    readonly fromMemoryId: string;
    readonly toMemoryId: string;
    readonly relationType: MemoryRelationType;
    readonly weight?: number;
    readonly nowMs?: number;
  },
): MemoryLinkRow {
  const db = getDrizzleDb(sqlite);
  const now = input.nowMs ?? Date.now();
  const existing = db
    .select()
    .from(memoryLinks)
    .where(
      and(
        eq(memoryLinks.fromMemoryId, input.fromMemoryId),
        eq(memoryLinks.toMemoryId, input.toMemoryId),
        eq(memoryLinks.relationType, input.relationType),
      ),
    )
    .get();

  if (existing) {
    return existing;
  }

  const row: MemoryLinkRow = {
    id: generateUuidV4(),
    fromMemoryId: input.fromMemoryId,
    toMemoryId: input.toMemoryId,
    relationType: input.relationType,
    weight: input.weight ?? 1.0,
    createdAt: now,
  };

  db.insert(memoryLinks).values(row).run();
  return row;
}

export function getRelatedMemories(
  sqlite: SQLiteDatabase,
  memoryId: string,
): RelatedMemoryResult[] {
  const db = getDrizzleDb(sqlite);
  const links = db
    .select()
    .from(memoryLinks)
    .where(
      or(
        eq(memoryLinks.fromMemoryId, memoryId),
        eq(memoryLinks.toMemoryId, memoryId),
      ),
    )
    .all();

  const results: RelatedMemoryResult[] = [];
  for (const link of links) {
    const isOutgoing = link.fromMemoryId === memoryId;
    const targetId = isOutgoing ? link.toMemoryId : link.fromMemoryId;
    const target = getMemoryById(sqlite, targetId);
    if (target) {
      results.push({
        link,
        memory: target,
        direction: isOutgoing ? 'outgoing' : 'incoming',
      });
    }
  }
  return results;
}

export function unlinkMemories(
  sqlite: SQLiteDatabase,
  fromMemoryId: string,
  toMemoryId: string,
  relationType: MemoryRelationType,
): boolean {
  const db = getDrizzleDb(sqlite);
  const result = db
    .delete(memoryLinks)
    .where(
      and(
        eq(memoryLinks.fromMemoryId, fromMemoryId),
        eq(memoryLinks.toMemoryId, toMemoryId),
        eq(memoryLinks.relationType, relationType),
      ),
    )
    .run();
  return result.changes > 0;
}
