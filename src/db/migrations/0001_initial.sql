-- 0001_initial.sql: Initial Recall AI SQLite schema (11 tables + FTS5 + 7 indexes)

-- 1. Raw Captures (immutable ingestion log)
CREATE TABLE IF NOT EXISTS captures (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  raw_text TEXT,
  local_file_uri TEXT,
  mime_type TEXT,
  file_size_bytes INTEGER,
  sha256_checksum TEXT,
  aurx_document_id TEXT,
  processing_status TEXT NOT NULL DEFAULT 'pending',
  error_message TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 2. Canonical Memories (synthesized searchable units)
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  capture_id TEXT REFERENCES captures(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'note',
  tags_json TEXT NOT NULL DEFAULT '[]',
  source_label TEXT,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  aurx_document_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Offline BM25 Full-Text Search over Memories
CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
  memory_id UNINDEXED,
  title,
  summary,
  body,
  tags_json,
  tokenize = 'porter unicode61'
);

-- 3. Extracted Structured Data: Expenses
CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  capture_id TEXT REFERENCES captures(id) ON DELETE SET NULL,
  merchant TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  tax_minor INTEGER,
  category TEXT NOT NULL DEFAULT 'uncategorized',
  payment_method TEXT,
  transaction_at INTEGER NOT NULL,
  confidence REAL NOT NULL DEFAULT 0.0,
  is_verified INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 4. Extracted Structured Data: Reminders / Tasks
CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  capture_id TEXT REFERENCES captures(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  notes TEXT,
  due_at INTEGER,
  recurrence_rule TEXT,
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'pending',
  local_notification_id TEXT,
  completed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 5. Extracted Structured Data: Calendar Events
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  capture_id TEXT REFERENCES captures(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  location TEXT,
  start_at INTEGER NOT NULL,
  end_at INTEGER,
  is_all_day INTEGER NOT NULL DEFAULT 0,
  attendees_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 6. Memory Knowledge Graph Links
CREATE TABLE IF NOT EXISTS memory_links (
  id TEXT PRIMARY KEY,
  from_memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  to_memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  relation_type TEXT NOT NULL,
  weight REAL NOT NULL DEFAULT 1.0,
  created_at INTEGER NOT NULL,
  UNIQUE(from_memory_id, to_memory_id, relation_type)
);

-- 7. Chat Sessions
CREATE TABLE IF NOT EXISTS chat_sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  project_id TEXT,
  last_message_preview TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 8. Chat Messages
CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'complete',
  retrieval_empty INTEGER NOT NULL DEFAULT 0,
  error_code TEXT,
  error_message TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 9. Chat Citations
CREATE TABLE IF NOT EXISTS chat_citations (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
  aurx_document_id TEXT,
  memory_id TEXT REFERENCES memories(id) ON DELETE SET NULL,
  epistemic_tier TEXT NOT NULL,
  score REAL,
  file_path TEXT,
  start_line INTEGER,
  end_line INTEGER,
  excerpt TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 10. Chat Agent Steps
CREATE TABLE IF NOT EXISTS chat_agent_steps (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
  step_type TEXT NOT NULL,
  label TEXT NOT NULL,
  detail_json TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- 11. Durable Sync & Processing Outbox
CREATE TABLE IF NOT EXISTS sync_outbox (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  operation_type TEXT NOT NULL,
  entity_table TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 5,
  next_retry_at INTEGER NOT NULL,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_captures_status ON captures(processing_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_memories_category_created ON memories(category, is_archived, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_tx_date ON expenses(transaction_at DESC);
CREATE INDEX IF NOT EXISTS idx_reminders_status_due ON reminders(status, due_at ASC);
CREATE INDEX IF NOT EXISTS idx_events_start ON events(start_at ASC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_outbox_pending ON sync_outbox(status, next_retry_at ASC);
