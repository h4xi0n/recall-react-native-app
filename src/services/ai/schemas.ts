import { z } from 'zod';

/**
 * Epistemic tier classification aligned with aurx.ai Citation contract.
 */
export const EpistemicTierSchema = z.enum([
  'verified',
  'evidence_backed',
  'inference',
  'unknown',
]);

export type EpistemicTier = z.infer<typeof EpistemicTierSchema>;

/**
 * GET /api/v1/health response contract.
 */
export const HealthResponseSchema = z.object({
  ok: z.boolean(),
  provider: z.string(),
  indexedDocs: z.number().int().nonnegative(),
  indexedChunks: z.number().int().nonnegative(),
});

export type HealthStatus = z.infer<typeof HealthResponseSchema>;

/**
 * Chat history turn sent in POST /api/v1/chat/stream (capped at <= 20).
 */
export const ChatHistoryTurnSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1),
});

export type ChatHistoryTurn = z.infer<typeof ChatHistoryTurnSchema>;

/**
 * POST /api/v1/chat/stream request contract mirroring @aurx/core ChatStreamRequestSchema.
 */
export const ChatStreamRequestSchema = z.object({
  sessionId: z.string().uuid(),
  message: z.string().min(1),
  history: z.array(ChatHistoryTurnSchema).max(20).optional(),
  topK: z.number().int().min(1).max(50).optional(),
  minScore: z.number().min(0).max(1).optional(),
  provider: z.string().optional(),
  audience: z.string().optional(),
  organizationId: z.string().optional(),
  projectId: z.string().optional(),
  sourceIds: z.array(z.string()).optional(),
});

export type ChatStreamRequest = z.infer<typeof ChatStreamRequestSchema>;

/**
 * Grounded citation item emitted in the SSE `citations` frame.
 */
export const CitationSchema = z.object({
  aurxDocumentId: z.string().nullable().optional(),
  memoryId: z.string().nullable().optional(),
  epistemicTier: EpistemicTierSchema,
  score: z.number().min(0).max(1).nullable().optional(),
  filePath: z.string().nullable().optional(),
  startLine: z.number().int().nullable().optional(),
  endLine: z.number().int().nullable().optional(),
  excerpt: z.string(),
});

export type Citation = z.infer<typeof CitationSchema>;

export const AgentStepTypeSchema = z.enum(['retrieval', 'tool', 'synthesis']);
export type AgentStepType = z.infer<typeof AgentStepTypeSchema>;

/**
 * 6 typed SSE frames emitted by POST /api/v1/chat/stream:
 * step, token, citations, retrieval_empty, error, done.
 */
export const SSEEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('step'),
    data: z.object({
      stepType: AgentStepTypeSchema,
      label: z.string().min(1),
      detail: z.unknown().optional(),
    }),
  }),
  z.object({
    type: z.literal('token'),
    data: z.object({
      delta: z.string(),
    }),
  }),
  z.object({
    type: z.literal('citations'),
    data: z.array(CitationSchema),
  }),
  z.object({
    type: z.literal('retrieval_empty'),
    data: z.object({
      reason: z.string(),
    }),
  }),
  z.object({
    type: z.literal('error'),
    data: z.object({
      code: z.string(),
      message: z.string(),
    }),
  }),
  z.object({
    type: z.literal('done'),
    data: z.record(z.string(), z.unknown()),
  }),
]);

export type SSEEvent = z.infer<typeof SSEEventSchema>;

/**
 * POST /api/v1/documents upload input & response contracts.
 */
export const DocumentUploadInputSchema = z.object({
  filename: z.string().min(1),
  content: z.string().min(1),
  visibility: z.enum(['private', 'org', 'public']).default('private'),
  allowedRoles: z.array(z.string()).default(['owner']),
  projectId: z.string().optional(),
  organizationId: z.string().optional(),
});

export type DocumentUploadInput = z.input<typeof DocumentUploadInputSchema>;

export const DocumentUploadResultSchema = z.object({
  id: z.string().min(1),
  filename: z.string().min(1),
  status: z.string().optional(),
  createdAt: z.string().optional(),
});

export type DocumentUploadResult = z.infer<typeof DocumentUploadResultSchema>;

/**
 * Strict Draft-07 aligned schemas for CaptureExtractionResult (additionalProperties: false).
 */
export const MemoryCategorySchema = z.enum([
  'note',
  'expense',
  'reminder',
  'event',
  'document',
  'voice',
]);

export const ExpenseCategorySchema = z.enum([
  'food',
  'travel',
  'software',
  'utilities',
  'shopping',
  'other',
  'uncategorized',
]);

export const ExtractedExpenseSchema = z
  .object({
    merchant: z.string().min(1),
    amount_minor: z.number().int().min(0),
    currency: z.string().regex(/^[A-Z]{3}$/),
    tax_minor: z.number().int().min(0).nullable(),
    category: ExpenseCategorySchema,
    payment_method: z.string().nullable(),
    transaction_at: z.string().datetime(),
    confidence: z.number().min(0).max(1),
  })
  .strict();

export type ExtractedExpense = z.infer<typeof ExtractedExpenseSchema>;

export const ExtractedReminderSchema = z
  .object({
    title: z.string().min(1).max(160),
    notes: z.string().nullable(),
    due_at: z.string().datetime().nullable(),
    recurrence_rule: z.string().nullable(),
    priority: z.enum(['low', 'normal', 'high']),
  })
  .strict();

export type ExtractedReminder = z.infer<typeof ExtractedReminderSchema>;

export const ExtractedEventSchema = z
  .object({
    title: z.string().min(1).max(160),
    location: z.string().nullable(),
    start_at: z.string().datetime(),
    end_at: z.string().datetime().nullable(),
    is_all_day: z.boolean(),
    attendees: z.array(z.string()),
  })
  .strict();

export type ExtractedEvent = z.infer<typeof ExtractedEventSchema>;

export const CaptureExtractionResultSchema = z
  .object({
    title: z.string().min(1).max(120),
    summary: z.string().min(1).max(400),
    category: MemoryCategorySchema,
    tags: z.array(z.string().min(1).max(32)).max(8),
    expenses: z.array(ExtractedExpenseSchema),
    reminders: z.array(ExtractedReminderSchema),
    events: z.array(ExtractedEventSchema),
  })
  .strict();

export type CaptureExtractionResult = z.infer<typeof CaptureExtractionResultSchema>;

/**
 * Strict Draft-07 aligned schema for Client-Side HITL Tool Approval Card.
 */
export const HitlActionTypeSchema = z.enum([
  'verify_expense',
  'schedule_reminder_notification',
  'create_calendar_event',
  'upload_aurx_doc',
  'delete_aurx_doc',
]);

export const HitlPayloadFieldSchema = z
  .object({
    key: z.string(),
    value: z.string(),
  })
  .strict();

export const HitlApprovalCardSchema = z
  .object({
    approval_id: z.string().uuid(),
    action_type: HitlActionTypeSchema,
    title: z.string().max(100),
    summary: z.string().max(280),
    risk_level: z.enum(['low', 'medium', 'high']),
    target_entity_id: z.string().uuid(),
    payload_preview: z
      .object({
        label: z.string(),
        fields: z.array(HitlPayloadFieldSchema),
      })
      .strict(),
    requires_explicit_confirm: z.boolean(),
  })
  .strict();

export type HitlApprovalCard = z.infer<typeof HitlApprovalCardSchema>;
