import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const captures = sqliteTable(
  'captures',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(), // 'text' | 'audio' | 'image' | 'document' | 'share_intent'
    rawText: text('raw_text'),
    localFileUri: text('local_file_uri'),
    mimeType: text('mime_type'),
    fileSizeBytes: integer('file_size_bytes'),
    sha256Checksum: text('sha256_checksum'),
    aurxDocumentId: text('aurx_document_id'),
    processingStatus: text('processing_status').notNull().default('pending'), // 'pending' | 'processing' | 'processed' | 'failed'
    errorMessage: text('error_message'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_captures_status').on(table.processingStatus, table.createdAt),
  ],
);

export const memories = sqliteTable(
  'memories',
  {
    id: text('id').primaryKey(),
    captureId: text('capture_id').references(() => captures.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    body: text('body').notNull(),
    category: text('category').notNull().default('note'), // 'note' | 'expense' | 'reminder' | 'event' | 'document' | 'voice'
    tagsJson: text('tags_json').notNull().default('[]'),
    sourceLabel: text('source_label'),
    isPinned: integer('is_pinned').notNull().default(0),
    isArchived: integer('is_archived').notNull().default(0),
    aurxDocumentId: text('aurx_document_id'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_memories_category_created').on(
      table.category,
      table.isArchived,
      table.createdAt,
    ),
  ],
);

export const expenses = sqliteTable(
  'expenses',
  {
    id: text('id').primaryKey(),
    memoryId: text('memory_id')
      .notNull()
      .references(() => memories.id, { onDelete: 'cascade' }),
    captureId: text('capture_id').references(() => captures.id, {
      onDelete: 'set null',
    }),
    merchant: text('merchant').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    currency: text('currency').notNull().default('USD'),
    taxMinor: integer('tax_minor'),
    category: text('category').notNull().default('uncategorized'), // 'food' | 'travel' | 'software' | 'utilities' | 'shopping' | 'other' | 'uncategorized'
    paymentMethod: text('payment_method'),
    transactionAt: integer('transaction_at').notNull(),
    confidence: real('confidence').notNull().default(0.0),
    isVerified: integer('is_verified').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [index('idx_expenses_tx_date').on(table.transactionAt)],
);

export const reminders = sqliteTable(
  'reminders',
  {
    id: text('id').primaryKey(),
    memoryId: text('memory_id')
      .notNull()
      .references(() => memories.id, { onDelete: 'cascade' }),
    captureId: text('capture_id').references(() => captures.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    notes: text('notes'),
    dueAt: integer('due_at'),
    recurrenceRule: text('recurrence_rule'),
    priority: text('priority').notNull().default('normal'), // 'low' | 'normal' | 'high'
    status: text('status').notNull().default('pending'), // 'pending' | 'completed' | 'snoozed'
    localNotificationId: text('local_notification_id'),
    completedAt: integer('completed_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_reminders_status_due').on(table.status, table.dueAt),
  ],
);

export const events = sqliteTable(
  'events',
  {
    id: text('id').primaryKey(),
    memoryId: text('memory_id')
      .notNull()
      .references(() => memories.id, { onDelete: 'cascade' }),
    captureId: text('capture_id').references(() => captures.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    location: text('location'),
    startAt: integer('start_at').notNull(),
    endAt: integer('end_at'),
    isAllDay: integer('is_all_day').notNull().default(0),
    attendeesJson: text('attendees_json').notNull().default('[]'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [index('idx_events_start').on(table.startAt)],
);

export const memoryLinks = sqliteTable(
  'memory_links',
  {
    id: text('id').primaryKey(),
    fromMemoryId: text('from_memory_id')
      .notNull()
      .references(() => memories.id, { onDelete: 'cascade' }),
    toMemoryId: text('to_memory_id')
      .notNull()
      .references(() => memories.id, { onDelete: 'cascade' }),
    relationType: text('relation_type').notNull(), // 'related_to' | 'follow_up_of' | 'mentions' | 'duplicate_of'
    weight: real('weight').notNull().default(1.0),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('uq_memory_links_edge').on(
      table.fromMemoryId,
      table.toMemoryId,
      table.relationType,
    ),
  ],
);

export const chatSessions = sqliteTable('chat_sessions', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  projectId: text('project_id'),
  lastMessagePreview: text('last_message_preview'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const chatMessages = sqliteTable(
  'chat_messages',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => chatSessions.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // 'user' | 'assistant'
    content: text('content').notNull(),
    status: text('status').notNull().default('complete'), // 'queued' | 'streaming' | 'complete' | 'error'
    retrievalEmpty: integer('retrieval_empty').notNull().default(0),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_chat_messages_session').on(table.sessionId, table.createdAt),
  ],
);

export const chatCitations = sqliteTable('chat_citations', {
  id: text('id').primaryKey(),
  messageId: text('message_id')
    .notNull()
    .references(() => chatMessages.id, { onDelete: 'cascade' }),
  aurxDocumentId: text('aurx_document_id'),
  memoryId: text('memory_id').references(() => memories.id, {
    onDelete: 'set null',
  }),
  epistemicTier: text('epistemic_tier').notNull(), // 'verified' | 'evidence_backed' | 'inference' | 'unknown'
  score: real('score'),
  filePath: text('file_path'),
  startLine: integer('start_line'),
  endLine: integer('end_line'),
  excerpt: text('excerpt').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const chatAgentSteps = sqliteTable('chat_agent_steps', {
  id: text('id').primaryKey(),
  messageId: text('message_id')
    .notNull()
    .references(() => chatMessages.id, { onDelete: 'cascade' }),
  stepType: text('step_type').notNull(), // 'retrieval' | 'tool' | 'synthesis'
  label: text('label').notNull(),
  detailJson: text('detail_json'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: integer('created_at').notNull(),
});

export const syncOutbox = sqliteTable(
  'sync_outbox',
  {
    id: text('id').primaryKey(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    operationType: text('operation_type').notNull(), // 'extract_capture' | 'upload_aurx_doc' | 'delete_aurx_doc' | 'send_chat_message'
    entityTable: text('entity_table').notNull(), // 'captures' | 'memories' | 'chat_messages'
    entityId: text('entity_id').notNull(),
    payloadJson: text('payload_json').notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'in_flight' | 'failed' | 'dead_letter' | 'completed'
    retryCount: integer('retry_count').notNull().default(0),
    maxRetries: integer('max_retries').notNull().default(5),
    nextRetryAt: integer('next_retry_at').notNull(),
    lastError: text('last_error'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_outbox_pending').on(table.status, table.nextRetryAt),
  ],
);

export const MEMORIES_FTS_DDL = `
CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
  memory_id UNINDEXED,
  title,
  summary,
  body,
  tags_json,
  tokenize = 'porter unicode61'
);`.trim();

export const schema = {
  captures,
  memories,
  expenses,
  reminders,
  events,
  memoryLinks,
  chatSessions,
  chatMessages,
  chatCitations,
  chatAgentSteps,
  syncOutbox,
};

export type CaptureRow = typeof captures.$inferSelect;
export type NewCaptureRow = typeof captures.$inferInsert;

export type MemoryRow = typeof memories.$inferSelect;
export type NewMemoryRow = typeof memories.$inferInsert;

export type ExpenseRow = typeof expenses.$inferSelect;
export type NewExpenseRow = typeof expenses.$inferInsert;

export type ReminderRow = typeof reminders.$inferSelect;
export type NewReminderRow = typeof reminders.$inferInsert;

export type EventRow = typeof events.$inferSelect;
export type NewEventRow = typeof events.$inferInsert;

export type MemoryLinkRow = typeof memoryLinks.$inferSelect;
export type NewMemoryLinkRow = typeof memoryLinks.$inferInsert;

export type ChatSessionRow = typeof chatSessions.$inferSelect;
export type NewChatSessionRow = typeof chatSessions.$inferInsert;

export type ChatMessageRow = typeof chatMessages.$inferSelect;
export type NewChatMessageRow = typeof chatMessages.$inferInsert;

export type ChatCitationRow = typeof chatCitations.$inferSelect;
export type NewChatCitationRow = typeof chatCitations.$inferInsert;

export type ChatAgentStepRow = typeof chatAgentSteps.$inferSelect;
export type NewChatAgentStepRow = typeof chatAgentSteps.$inferInsert;

export type SyncOutboxRow = typeof syncOutbox.$inferSelect;
export type NewSyncOutboxRow = typeof syncOutbox.$inferInsert;
