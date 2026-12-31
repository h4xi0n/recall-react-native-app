import type { SQLiteDatabase } from 'expo-sqlite';
import { buildIdempotencyKey, sha256String } from '@core/utils/hash';
import { generateUuidV4 } from '@core/utils/uuid';
import { getDrizzleDb } from '@db/client';
import type {
  CaptureKind,
  CaptureProcessingStatus,
} from '@db/repositories/captureRepository';
import type { MemoryCategory } from '@db/repositories/memoryRepository';
import { MAX_OUTBOX_RETRIES } from '@db/repositories/outboxRepository';
import {
  captures,
  memories,
  syncOutbox,
  type CaptureRow,
  type MemoryRow,
  type SyncOutboxRow,
} from '@db/schema';
import {
  mediaFileStore as defaultMediaFileStore,
  type ManagedMediaFile,
  type MediaFileStore,
} from '@services/storage/mediaFileStore';

export type CaptureProcessingUiState =
  | 'Captured'
  | 'Processing'
  | 'Organized'
  | 'Action required';

export interface SaveCaptureInput {
  readonly kind: CaptureKind;
  readonly rawText?: string | null;
  readonly sourceUri?: string | null;
  readonly mimeType?: string | null;
  readonly originalFileName?: string | null;
  readonly title?: string | null;
  readonly sourceLabel?: string | null;
  readonly tags?: readonly string[];
  readonly cloudSyncConsent: boolean;
  readonly nowMs?: number;
}

export interface SaveCaptureResult {
  readonly capture: CaptureRow;
  readonly memory: MemoryRow;
  readonly outboxItems: readonly SyncOutboxRow[];
  readonly persistedMedia: ManagedMediaFile | null;
  readonly uiStatus: CaptureProcessingUiState;
}

const KIND_DEFAULT_LABELS: Record<CaptureKind, string> = {
  text: 'Quick Note',
  audio: 'Voice Memo',
  image: 'Camera Capture',
  document: 'Document Capture',
  share_intent: 'Shared Item',
};

const KIND_TO_MEMORY_CATEGORY: Record<CaptureKind, MemoryCategory> = {
  text: 'note',
  audio: 'voice',
  image: 'note',
  document: 'document',
  share_intent: 'note',
};

export function getCaptureProcessingUiState(
  status: CaptureProcessingStatus,
  hasPendingHitl = false,
): CaptureProcessingUiState {
  if (status === 'failed' || hasPendingHitl) {
    return 'Action required';
  }
  if (status === 'processing') {
    return 'Processing';
  }
  if (status === 'processed') {
    return 'Organized';
  }
  return 'Captured';
}

function deriveMemoryTitle(input: SaveCaptureInput): string {
  const explicitTitle = input.title?.trim();
  if (explicitTitle) {
    return explicitTitle.slice(0, 80);
  }

  const trimmedText = input.rawText?.trim();
  if (trimmedText) {
    const firstLine = trimmedText.split(/\r?\n/)[0]?.trim() ?? '';
    if (firstLine.length > 0) {
      return firstLine.length > 60 ? `${firstLine.slice(0, 57)}...` : firstLine;
    }
  }

  const fileName = input.originalFileName?.trim();
  if (fileName) {
    return fileName.slice(0, 80);
  }

  return KIND_DEFAULT_LABELS[input.kind];
}

function deriveMemoryBody(
  input: SaveCaptureInput,
  persistedMedia: ManagedMediaFile | null,
): string {
  const trimmedText = input.rawText?.trim();
  if (trimmedText) {
    return trimmedText;
  }

  const fileName = input.originalFileName?.trim() || persistedMedia?.fileName;
  if (fileName) {
    return `Captured ${input.kind}: ${fileName}`;
  }

  return `Captured ${KIND_DEFAULT_LABELS[input.kind]}`;
}

export async function saveCaptureToLocalPipeline(
  sqlite: SQLiteDatabase,
  input: SaveCaptureInput,
  deps?: { readonly mediaStore?: MediaFileStore },
): Promise<SaveCaptureResult> {
  const trimmedText = input.rawText?.trim() ?? '';
  const trimmedUri = input.sourceUri?.trim() ?? '';

  if (!trimmedText && !trimmedUri) {
    throw new Error('Capture requires either text content or a media file.');
  }

  const now = input.nowMs ?? Date.now();
  const mediaStore = deps?.mediaStore ?? defaultMediaFileStore;

  const persistedMedia = trimmedUri
    ? await mediaStore.persistMediaFile({
        sourceUri: trimmedUri,
        mimeType: input.mimeType,
        originalName: input.originalFileName,
      })
    : null;

  const captureId = generateUuidV4();
  const memoryId = generateUuidV4();

  const title = deriveMemoryTitle(input);
  const body = deriveMemoryBody(input, persistedMedia);
  const summary = body.length > 160 ? `${body.slice(0, 157)}...` : body;
  const tagsJson = JSON.stringify(input.tags ?? []);
  const category = KIND_TO_MEMORY_CATEGORY[input.kind];
  const sourceLabel = input.sourceLabel ?? KIND_DEFAULT_LABELS[input.kind];

  const initialStatus: CaptureProcessingStatus = 'pending';

  const sha256Checksum =
    persistedMedia?.sha256Checksum ??
    (trimmedText ? await sha256String(trimmedText) : null);

  const captureRow: CaptureRow = {
    id: captureId,
    kind: input.kind,
    rawText: trimmedText || null,
    localFileUri: persistedMedia?.uri ?? null,
    mimeType: persistedMedia?.mimeType ?? input.mimeType ?? null,
    fileSizeBytes: persistedMedia?.sizeBytes ?? null,
    sha256Checksum,
    aurxDocumentId: null,
    processingStatus: initialStatus,
    errorMessage: null,
    createdAt: now,
    updatedAt: now,
  };

  const memoryRow: MemoryRow = {
    id: memoryId,
    captureId,
    title,
    summary,
    body,
    category,
    tagsJson,
    sourceLabel,
    isPinned: 0,
    isArchived: 0,
    aurxDocumentId: null,
    createdAt: now,
    updatedAt: now,
  };

  const extractIdempotencyKey = await buildIdempotencyKey(
    'extract_capture',
    captureId,
    1,
  );

  const extractOutboxRow: SyncOutboxRow = {
    id: generateUuidV4(),
    idempotencyKey: extractIdempotencyKey,
    operationType: 'extract_capture',
    entityTable: 'captures',
    entityId: captureId,
    payloadJson: JSON.stringify({
      captureId,
      memoryId,
      kind: input.kind,
      rawText: captureRow.rawText,
      localFileUri: captureRow.localFileUri,
      mimeType: captureRow.mimeType,
    }),
    status: 'pending',
    retryCount: 0,
    maxRetries: MAX_OUTBOX_RETRIES,
    nextRetryAt: now,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  };

  const outboxRows: SyncOutboxRow[] = [extractOutboxRow];

  if (input.cloudSyncConsent) {
    const uploadIdempotencyKey = await buildIdempotencyKey(
      'upload_aurx_doc',
      captureId,
      1,
    );

    const uploadOutboxRow: SyncOutboxRow = {
      id: generateUuidV4(),
      idempotencyKey: uploadIdempotencyKey,
      operationType: 'upload_aurx_doc',
      entityTable: 'captures',
      entityId: captureId,
      payloadJson: JSON.stringify({
        captureId,
        memoryId,
        kind: input.kind,
        localFileUri: captureRow.localFileUri,
        mimeType: captureRow.mimeType,
        sha256Checksum: captureRow.sha256Checksum,
      }),
      status: 'pending',
      retryCount: 0,
      maxRetries: MAX_OUTBOX_RETRIES,
      nextRetryAt: now,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };

    outboxRows.push(uploadOutboxRow);
  }

  await sqlite.withTransactionAsync(async () => {
    const db = getDrizzleDb(sqlite);
    db.insert(captures).values(captureRow).run();
    db.insert(memories).values(memoryRow).run();

    await sqlite.runAsync(
      'INSERT INTO memories_fts (memory_id, title, summary, body, tags_json) VALUES (?, ?, ?, ?, ?);',
      [
        memoryRow.id,
        memoryRow.title,
        memoryRow.summary,
        memoryRow.body,
        memoryRow.tagsJson,
      ],
    );

    for (const outboxRow of outboxRows) {
      db.insert(syncOutbox).values(outboxRow).run();
    }
  });

  return {
    capture: captureRow,
    memory: memoryRow,
    outboxItems: outboxRows,
    persistedMedia,
    uiStatus: getCaptureProcessingUiState(initialStatus),
  };
}
