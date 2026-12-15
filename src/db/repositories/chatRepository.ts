import { asc, desc, eq } from 'drizzle-orm';
import type { SQLiteDatabase } from 'expo-sqlite';
import { generateUuidV4 } from '@core/utils/uuid';
import { getDrizzleDb } from '../client';
import {
  chatAgentSteps,
  chatCitations,
  chatMessages,
  chatSessions,
  type ChatAgentStepRow,
  type ChatCitationRow,
  type ChatMessageRow,
  type ChatSessionRow,
} from '../schema';

export type ChatMessageRole = 'user' | 'assistant';
export type ChatMessageStatus = 'queued' | 'streaming' | 'complete' | 'error';
export type EpistemicTier = 'verified' | 'evidence_backed' | 'inference' | 'unknown';
export type AgentStepType = 'retrieval' | 'tool' | 'synthesis';

export interface CreateChatSessionInput {
  readonly id?: string;
  readonly title: string;
  readonly projectId?: string | null;
  readonly nowMs?: number;
}

export interface CreateChatMessageInput {
  readonly id?: string;
  readonly sessionId: string;
  readonly role: ChatMessageRole;
  readonly content: string;
  readonly status?: ChatMessageStatus;
  readonly retrievalEmpty?: boolean;
  readonly errorCode?: string | null;
  readonly errorMessage?: string | null;
  readonly nowMs?: number;
}

export interface SaveCitationInput {
  readonly id?: string;
  readonly aurxDocumentId?: string | null;
  readonly memoryId?: string | null;
  readonly epistemicTier: EpistemicTier;
  readonly score?: number | null;
  readonly filePath?: string | null;
  readonly startLine?: number | null;
  readonly endLine?: number | null;
  readonly excerpt: string;
  readonly sortOrder?: number;
}

export interface SaveAgentStepInput {
  readonly id?: string;
  readonly stepType: AgentStepType;
  readonly label: string;
  readonly detailJson?: string | null;
  readonly sortOrder?: number;
  readonly nowMs?: number;
}

export function createSession(
  sqlite: SQLiteDatabase,
  input: CreateChatSessionInput,
): ChatSessionRow {
  const db = getDrizzleDb(sqlite);
  const now = input.nowMs ?? Date.now();
  const row: ChatSessionRow = {
    id: input.id ?? generateUuidV4(),
    title: input.title,
    projectId: input.projectId ?? null,
    lastMessagePreview: null,
    createdAt: now,
    updatedAt: now,
  };
  db.insert(chatSessions).values(row).run();
  return row;
}

export function getSessionById(
  sqlite: SQLiteDatabase,
  id: string,
): ChatSessionRow | null {
  const db = getDrizzleDb(sqlite);
  return db.select().from(chatSessions).where(eq(chatSessions.id, id)).get() ?? null;
}

export function listSessions(
  sqlite: SQLiteDatabase,
  limit = 50,
): ChatSessionRow[] {
  const db = getDrizzleDb(sqlite);
  return db
    .select()
    .from(chatSessions)
    .orderBy(desc(chatSessions.updatedAt))
    .limit(limit)
    .all();
}

export function deleteSession(sqlite: SQLiteDatabase, id: string): boolean {
  const db = getDrizzleDb(sqlite);
  const result = db.delete(chatSessions).where(eq(chatSessions.id, id)).run();
  return result.changes > 0;
}

export async function createMessage(
  sqlite: SQLiteDatabase,
  input: CreateChatMessageInput,
): Promise<ChatMessageRow> {
  const now = input.nowMs ?? Date.now();
  const row: ChatMessageRow = {
    id: input.id ?? generateUuidV4(),
    sessionId: input.sessionId,
    role: input.role,
    content: input.content,
    status: input.status ?? 'complete',
    retrievalEmpty: input.retrievalEmpty ? 1 : 0,
    errorCode: input.errorCode ?? null,
    errorMessage: input.errorMessage ?? null,
    createdAt: now,
    updatedAt: now,
  };

  const preview = input.content.trim().slice(0, 120);

  await sqlite.withTransactionAsync(async () => {
    const db = getDrizzleDb(sqlite);
    db.insert(chatMessages).values(row).run();
    db.update(chatSessions)
      .set({
        lastMessagePreview: preview.length > 0 ? preview : null,
        updatedAt: now,
      })
      .where(eq(chatSessions.id, input.sessionId))
      .run();
  });

  return row;
}

export function updateMessageContentAndStatus(
  sqlite: SQLiteDatabase,
  id: string,
  patch: {
    readonly content?: string;
    readonly status?: ChatMessageStatus;
    readonly retrievalEmpty?: boolean;
    readonly errorCode?: string | null;
    readonly errorMessage?: string | null;
    readonly nowMs?: number;
  },
): ChatMessageRow | null {
  const db = getDrizzleDb(sqlite);
  const existing = db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.id, id))
    .get();
  if (!existing) {
    return null;
  }

  const now = patch.nowMs ?? Date.now();
  const updated: ChatMessageRow = {
    ...existing,
    content: patch.content ?? existing.content,
    status: patch.status ?? existing.status,
    retrievalEmpty:
      patch.retrievalEmpty !== undefined
        ? patch.retrievalEmpty
          ? 1
          : 0
        : existing.retrievalEmpty,
    errorCode:
      patch.errorCode !== undefined ? patch.errorCode : existing.errorCode,
    errorMessage:
      patch.errorMessage !== undefined ? patch.errorMessage : existing.errorMessage,
    updatedAt: now,
  };

  db.update(chatMessages).set(updated).where(eq(chatMessages.id, id)).run();
  return updated;
}

export function listMessagesBySession(
  sqlite: SQLiteDatabase,
  sessionId: string,
): ChatMessageRow[] {
  const db = getDrizzleDb(sqlite);
  return db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, sessionId))
    .orderBy(asc(chatMessages.createdAt))
    .all();
}

export async function saveCitations(
  sqlite: SQLiteDatabase,
  messageId: string,
  items: readonly SaveCitationInput[],
): Promise<ChatCitationRow[]> {
  const rows: ChatCitationRow[] = items.map((item, idx) => ({
    id: item.id ?? generateUuidV4(),
    messageId,
    aurxDocumentId: item.aurxDocumentId ?? null,
    memoryId: item.memoryId ?? null,
    epistemicTier: item.epistemicTier,
    score: item.score ?? null,
    filePath: item.filePath ?? null,
    startLine: item.startLine ?? null,
    endLine: item.endLine ?? null,
    excerpt: item.excerpt,
    sortOrder: item.sortOrder ?? idx,
  }));

  await sqlite.withTransactionAsync(async () => {
    const db = getDrizzleDb(sqlite);
    db.delete(chatCitations).where(eq(chatCitations.messageId, messageId)).run();
    if (rows.length > 0) {
      db.insert(chatCitations).values(rows).run();
    }
  });

  return rows;
}

export function listCitationsByMessage(
  sqlite: SQLiteDatabase,
  messageId: string,
): ChatCitationRow[] {
  const db = getDrizzleDb(sqlite);
  return db
    .select()
    .from(chatCitations)
    .where(eq(chatCitations.messageId, messageId))
    .orderBy(asc(chatCitations.sortOrder))
    .all();
}

export async function saveAgentSteps(
  sqlite: SQLiteDatabase,
  messageId: string,
  items: readonly SaveAgentStepInput[],
): Promise<ChatAgentStepRow[]> {
  const rows: ChatAgentStepRow[] = items.map((item, idx) => ({
    id: item.id ?? generateUuidV4(),
    messageId,
    stepType: item.stepType,
    label: item.label,
    detailJson: item.detailJson ?? null,
    sortOrder: item.sortOrder ?? idx,
    createdAt: item.nowMs ?? Date.now(),
  }));

  await sqlite.withTransactionAsync(async () => {
    const db = getDrizzleDb(sqlite);
    db.delete(chatAgentSteps)
      .where(eq(chatAgentSteps.messageId, messageId))
      .run();
    if (rows.length > 0) {
      db.insert(chatAgentSteps).values(rows).run();
    }
  });

  return rows;
}

export function listAgentStepsByMessage(
  sqlite: SQLiteDatabase,
  messageId: string,
): ChatAgentStepRow[] {
  const db = getDrizzleDb(sqlite);
  return db
    .select()
    .from(chatAgentSteps)
    .where(eq(chatAgentSteps.messageId, messageId))
    .orderBy(asc(chatAgentSteps.sortOrder))
    .all();
}
