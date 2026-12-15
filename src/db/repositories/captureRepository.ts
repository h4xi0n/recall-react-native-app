import { desc, eq } from 'drizzle-orm';
import type { SQLiteDatabase } from 'expo-sqlite';
import { generateUuidV4 } from '@core/utils/uuid';
import { getDrizzleDb } from '../client';
import { captures, type CaptureRow } from '../schema';

export type CaptureKind = 'text' | 'audio' | 'image' | 'document' | 'share_intent';
export type CaptureProcessingStatus = 'pending' | 'processing' | 'processed' | 'failed';

export interface CreateCaptureInput {
  readonly id?: string;
  readonly kind: CaptureKind;
  readonly rawText?: string | null;
  readonly localFileUri?: string | null;
  readonly mimeType?: string | null;
  readonly fileSizeBytes?: number | null;
  readonly sha256Checksum?: string | null;
  readonly aurxDocumentId?: string | null;
  readonly processingStatus?: CaptureProcessingStatus;
  readonly nowMs?: number;
}

export function createCapture(
  sqlite: SQLiteDatabase,
  input: CreateCaptureInput,
): CaptureRow {
  const db = getDrizzleDb(sqlite);
  const now = input.nowMs ?? Date.now();
  const id = input.id ?? generateUuidV4();

  const row: CaptureRow = {
    id,
    kind: input.kind,
    rawText: input.rawText ?? null,
    localFileUri: input.localFileUri ?? null,
    mimeType: input.mimeType ?? null,
    fileSizeBytes: input.fileSizeBytes ?? null,
    sha256Checksum: input.sha256Checksum ?? null,
    aurxDocumentId: input.aurxDocumentId ?? null,
    processingStatus: input.processingStatus ?? 'pending',
    errorMessage: null,
    createdAt: now,
    updatedAt: now,
  };

  db.insert(captures).values(row).run();
  return row;
}

export function getCaptureById(
  sqlite: SQLiteDatabase,
  id: string,
): CaptureRow | null {
  const db = getDrizzleDb(sqlite);
  return db.select().from(captures).where(eq(captures.id, id)).get() ?? null;
}

export function getCaptureByChecksum(
  sqlite: SQLiteDatabase,
  sha256Checksum: string,
): CaptureRow | null {
  const db = getDrizzleDb(sqlite);
  return (
    db
      .select()
      .from(captures)
      .where(eq(captures.sha256Checksum, sha256Checksum))
      .get() ?? null
  );
}

export function listCaptures(
  sqlite: SQLiteDatabase,
  options?: { status?: CaptureProcessingStatus; limit?: number },
): CaptureRow[] {
  const db = getDrizzleDb(sqlite);
  const limit = options?.limit ?? 50;

  if (options?.status) {
    return db
      .select()
      .from(captures)
      .where(eq(captures.processingStatus, options.status))
      .orderBy(desc(captures.createdAt))
      .limit(limit)
      .all();
  }

  return db
    .select()
    .from(captures)
    .orderBy(desc(captures.createdAt))
    .limit(limit)
    .all();
}

export function updateCaptureStatus(
  sqlite: SQLiteDatabase,
  id: string,
  processingStatus: CaptureProcessingStatus,
  options?: {
    errorMessage?: string | null;
    aurxDocumentId?: string | null;
    nowMs?: number;
  },
): CaptureRow | null {
  const db = getDrizzleDb(sqlite);
  const now = options?.nowMs ?? Date.now();

  const updateValues: Partial<CaptureRow> = {
    processingStatus,
    updatedAt: now,
  };

  if (options?.errorMessage !== undefined) {
    updateValues.errorMessage = options.errorMessage;
  }
  if (options?.aurxDocumentId !== undefined) {
    updateValues.aurxDocumentId = options.aurxDocumentId;
  }

  db.update(captures).set(updateValues).where(eq(captures.id, id)).run();
  return getCaptureById(sqlite, id);
}

export function deleteCapture(sqlite: SQLiteDatabase, id: string): boolean {
  const db = getDrizzleDb(sqlite);
  const result = db.delete(captures).where(eq(captures.id, id)).run();
  return result.changes > 0;
}
