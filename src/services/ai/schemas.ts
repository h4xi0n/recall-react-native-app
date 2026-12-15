import { z } from 'zod';

export const EpistemicTierSchema = z.enum([
  'verified',
  'evidence_backed',
  'inference',
  'unknown',
]);

export type EpistemicTier = z.infer<typeof EpistemicTierSchema>;

export const AgentStepTypeSchema = z.enum(['retrieval', 'tool', 'synthesis']);

export type AgentStepType = z.infer<typeof AgentStepTypeSchema>;

export const HealthResponseSchema = z.object({
  ok: z.boolean(),
  provider: z.string().optional(),
  indexedDocs: z.number().int().nonnegative().optional(),
  indexedChunks: z.number().int().nonnegative().optional(),
});

export type HealthStatus = z.infer<typeof HealthResponseSchema>;

export const ChatHistoryItemSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string(),
});

export type ChatHistoryItem = z.infer<typeof ChatHistoryItemSchema>;

export const ChatStreamRequestSchema = z.object({
  sessionId: z.string().min(1),
  message: z.string().min(1),
  history: z.array(ChatHistoryItemSchema).max(20).optional(),
  topK: z.number().int().min(1).max(20).optional(),
  minScore: z.number().min(0).max(1).optional(),
  provider: z.string().optional(),
  audience: z.string().optional(),
  organizationId: z.string().optional(),
  projectId: z.string().optional(),
  sourceIds: z.array(z.string()).optional(),
});

export type ChatStreamRequest = z.infer<typeof ChatStreamRequestSchema>;

export const SseStepPayloadSchema = z.object({
  stepType: AgentStepTypeSchema,
  label: z.string().min(1),
  detail: z.record(z.string(), z.unknown()).nullable().optional(),
});

export type SseStepPayload = z.infer<typeof SseStepPayloadSchema>;

export const SseTokenPayloadSchema = z.object({
  delta: z.string(),
});

export type SseTokenPayload = z.infer<typeof SseTokenPayloadSchema>;

export const SseCitationItemSchema = z.object({
  aurxDocumentId: z.string().nullable().optional(),
  memoryId: z.string().nullable().optional(),
  epistemicTier: EpistemicTierSchema,
  score: z.number().min(0).max(1).nullable().optional(),
  filePath: z.string().nullable().optional(),
  startLine: z.number().int().nonnegative().nullable().optional(),
  endLine: z.number().int().nonnegative().nullable().optional(),
  excerpt: z.string(),
});

export type SseCitationItem = z.infer<typeof SseCitationItemSchema>;

export const SseCitationsPayloadSchema = z.union([
  z.array(SseCitationItemSchema),
  z
    .object({
      citations: z.array(SseCitationItemSchema),
    })
    .transform((obj) => obj.citations),
]);

export const SseRetrievalEmptyPayloadSchema = z.object({
  reason: z.string().optional(),
});

export type SseRetrievalEmptyPayload = z.infer<typeof SseRetrievalEmptyPayloadSchema>;

export const SseErrorPayloadSchema = z.object({
  code: z.string().optional(),
  message: z.string(),
});

export type SseErrorPayload = z.infer<typeof SseErrorPayloadSchema>;

export const SseDonePayloadSchema = z.record(z.string(), z.unknown());

export const DocumentUploadInputSchema = z.object({
  filename: z.string().min(1),
  content: z.string().min(1),
  visibility: z.enum(['private', 'org', 'public']).optional(),
  allowedRoles: z.array(z.string()).optional(),
  projectId: z.string().optional(),
});

export type DocumentUploadInput = z.infer<typeof DocumentUploadInputSchema>;

export const DocumentUploadResultSchema = z.object({
  id: z.string().min(1),
  filename: z.string(),
  createdAt: z.string().optional(),
});

export type DocumentUploadResult = z.infer<typeof DocumentUploadResultSchema>;

export const AurxDocumentItemSchema = z.object({
  id: z.string().min(1),
  filename: z.string(),
  visibility: z.string().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export type AurxDocumentItem = z.infer<typeof AurxDocumentItemSchema>;

export const AurxDocumentListSchema = z.union([
  z.array(AurxDocumentItemSchema),
  z
    .object({
      documents: z.array(AurxDocumentItemSchema),
    })
    .transform((obj) => obj.documents),
]);

export const ExtractedExpenseSchema = z
  .object({
    merchant: z.string().min(1),
    amount_minor: z.number().int().nonnegative(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    tax_minor: z.number().int().nonnegative().nullable(),
    category: z.enum([
      'food',
      'travel',
      'software',
      'utilities',
      'shopping',
      'other',
      'uncategorized',
    ]),
    payment_method: z.string().nullable(),
    transaction_at: z.string().min(1),
    confidence: z.number().min(0).max(1),
  })
  .strict();

export type ExtractedExpense = z.infer<typeof ExtractedExpenseSchema>;

export const ExtractedReminderSchema = z
  .object({
    title: z.string().min(1).max(160),
    notes: z.string().nullable(),
    due_at: z.string().nullable(),
    recurrence_rule: z.string().nullable(),
    priority: z.enum(['low', 'normal', 'high']),
  })
  .strict();

export type ExtractedReminder = z.infer<typeof ExtractedReminderSchema>;

export const ExtractedEventSchema = z
  .object({
    title: z.string().min(1).max(160),
    location: z.string().nullable(),
    start_at: z.string().min(1),
    end_at: z.string().nullable(),
    is_all_day: z.boolean(),
    attendees: z.array(z.string()),
  })
  .strict();

export type ExtractedEvent = z.infer<typeof ExtractedEventSchema>;

export const CaptureExtractionResultSchema = z
  .object({
    title: z.string().min(1).max(120),
    summary: z.string().min(1).max(400),
    category: z.enum([
      'note',
      'expense',
      'reminder',
      'event',
      'document',
      'voice',
    ]),
    tags: z.array(z.string().min(1).max(32)).max(8),
    expenses: z.array(ExtractedExpenseSchema),
    reminders: z.array(ExtractedReminderSchema),
    events: z.array(ExtractedEventSchema),
  })
  .strict();

export type CaptureExtractionResult = z.infer<
  typeof CaptureExtractionResultSchema
>;

export const HitlActionTypeSchema = z.enum([
  'verify_expense',
  'schedule_reminder_notification',
  'create_calendar_event',
  'upload_aurx_doc',
  'delete_aurx_doc',
]);

export type HitlActionType = z.infer<typeof HitlActionTypeSchema>;

export const HitlPayloadFieldSchema = z
  .object({
    key: z.string().min(1),
    value: z.string(),
  })
  .strict();

export const HitlApprovalCardSchema = z
  .object({
    approval_id: z.string().min(1),
    action_type: HitlActionTypeSchema,
    title: z.string().min(1).max(100),
    summary: z.string().min(1).max(280),
    risk_level: z.enum(['low', 'medium', 'high']),
    target_entity_id: z.string().min(1),
    payload_preview: z
      .object({
        label: z.string().min(1),
        fields: z.array(HitlPayloadFieldSchema),
      })
      .strict(),
    requires_explicit_confirm: z.boolean(),
  })
  .strict();

export type HitlApprovalCard = z.infer<typeof HitlApprovalCardSchema>;
