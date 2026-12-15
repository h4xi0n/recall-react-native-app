import type { SQLiteDatabase } from 'expo-sqlite';
import { createMemory } from '@db/repositories/memoryRepository';
import { createTestDb } from '@db/__tests__/testDbHarness';
import { MockAiAdapter } from '../mockAiAdapter';
import {
  CaptureExtractionResultSchema,
  HitlApprovalCardSchema,
  type SSEEvent,
} from '../schemas';
import {
  ALL_DAY_EVENT_INPUT,
  AMBIGUOUS_BLURRY_RECEIPT_INPUT,
  BLUE_BOTTLE_RECEIPT_INPUT,
  INDIAN_UPI_RECEIPT_INPUT,
  TIMED_EVENT_OMITTED_END_INPUT,
  VOICE_NOTE_MIXED_INPUT,
} from '../__fixtures__/goldenExtractions';

describe('MockAiAdapter & schemas (Test #10)', () => {
  let db: SQLiteDatabase;

  beforeEach(() => {
    db = createTestDb();
  });

  it('extracts USD and INR golden receipts with exact integer minor units and flags low-confidence blurry receipts', async () => {
    const adapter = new MockAiAdapter({ nowMs: () => 1_700_000_000_000 });

    const usdResult = await adapter.extractCaptureInsights(BLUE_BOTTLE_RECEIPT_INPUT);
    expect(CaptureExtractionResultSchema.safeParse(usdResult).success).toBe(true);
    expect(usdResult.category).toBe('expense');
    expect(usdResult.expenses[0]).toMatchObject({
      amount_minor: 1254,
      tax_minor: 104,
      currency: 'USD',
      category: 'food',
      payment_method: 'VISA ****4242',
    });
    expect(usdResult.expenses[0]!.confidence).toBeGreaterThanOrEqual(0.75);

    const inrResult = await adapter.extractCaptureInsights(INDIAN_UPI_RECEIPT_INPUT);
    expect(inrResult.expenses[0]).toMatchObject({
      amount_minor: 49900,
      tax_minor: 4900,
      currency: 'INR',
    });

    const blurryResult = await adapter.extractCaptureInsights(
      AMBIGUOUS_BLURRY_RECEIPT_INPUT,
    );
    expect(blurryResult.expenses[0]!.amount_minor).toBe(1999);
    expect(blurryResult.expenses[0]!.confidence).toBeLessThan(0.75);
  });

  it('extracts mixed voice note (reminder + expense) and timed/all-day events', async () => {
    const adapter = new MockAiAdapter();

    const voiceResult = await adapter.extractCaptureInsights(VOICE_NOTE_MIXED_INPUT);
    expect(voiceResult.category).toBe('reminder');
    expect(voiceResult.reminders).toHaveLength(1);
    expect(voiceResult.reminders[0]!.priority).toBe('high');
    expect(voiceResult.reminders[0]!.due_at).toBe('2026-12-18T17:00:00.000Z');
    expect(voiceResult.expenses).toHaveLength(1);
    expect(voiceResult.expenses[0]).toMatchObject({
      merchant: 'Uber',
      amount_minor: 4200,
      currency: 'USD',
      category: 'travel',
    });

    const timedEvent = await adapter.extractCaptureInsights(
      TIMED_EVENT_OMITTED_END_INPUT,
    );
    expect(timedEvent.category).toBe('event');
    expect(timedEvent.events[0]).toMatchObject({
      start_at: '2026-12-20T10:00:00.000Z',
      end_at: null,
      is_all_day: false,
      attendees: ['alice@example.com'],
    });

    const allDayEvent = await adapter.extractCaptureInsights(ALL_DAY_EVENT_INPUT);
    expect(allDayEvent.category).toBe('event');
    expect(allDayEvent.events[0]).toMatchObject({
      start_at: '2026-12-22T00:00:00.000Z',
      end_at: null,
      is_all_day: true,
    });
  });

  it('enforces strict schemas (additionalProperties: false) on CaptureExtractionResult and HitlApprovalCard', () => {
    const validCard = HitlApprovalCardSchema.safeParse({
      approval_id: '11111111-1111-4111-8111-111111111111',
      action_type: 'verify_expense',
      title: 'Verify Low-Confidence Receipt',
      summary: 'Confirm amount $19.99 before saving to ledger.',
      risk_level: 'low',
      target_entity_id: '22222222-2222-4222-8222-222222222222',
      payload_preview: {
        label: 'Receipt Details',
        fields: [{ key: 'Amount', value: '$19.99' }],
      },
      requires_explicit_confirm: true,
    });
    expect(validCard.success).toBe(true);

    const extraPropCard = HitlApprovalCardSchema.safeParse({
      approval_id: '11111111-1111-4111-8111-111111111111',
      action_type: 'verify_expense',
      title: 'Verify',
      summary: 'Confirm',
      risk_level: 'low',
      target_entity_id: '22222222-2222-4222-8222-222222222222',
      payload_preview: { label: 'Details', fields: [] },
      requires_explicit_confirm: true,
      unexpectedExtraField: 'should-fail',
    });
    expect(extraPropCard.success).toBe(false);
  });

  it('streams grounded citations from memories_fts and emits retrieval_empty when no memories match', async () => {
    const seeded = await createMemory(db, {
      title: 'Blue Bottle Coffee Receipt',
      summary: 'Spent $12.54 on Latte Oat and Croissant.',
      body: 'BLUE BOTTLE COFFEE TOTAL $12.54 VISA ****4242',
      category: 'expense',
      tags: ['coffee', 'receipt'],
      aurxDocumentId: 'aurx-doc-coffee-1',
    });

    const adapter = new MockAiAdapter({ db });

    const groundedEvents: SSEEvent[] = [];
    for await (const ev of adapter.streamChat({
      sessionId: '11111111-1111-4111-8111-111111111111',
      message: 'Blue Bottle coffee',
    })) {
      groundedEvents.push(ev);
    }

    expect(groundedEvents.some((e) => e.type === 'step')).toBe(true);
    expect(groundedEvents.some((e) => e.type === 'token')).toBe(true);
    expect(groundedEvents[groundedEvents.length - 1]?.type).toBe('done');

    const citationsEvent = groundedEvents.find((e) => e.type === 'citations');
    expect(citationsEvent?.type).toBe('citations');
    if (citationsEvent?.type === 'citations') {
      expect(citationsEvent.data[0]).toMatchObject({
        memoryId: seeded.id,
        aurxDocumentId: 'aurx-doc-coffee-1',
        epistemicTier: 'verified',
      });
    }

    const emptyEvents: SSEEvent[] = [];
    for await (const ev of adapter.streamChat({
      sessionId: '11111111-1111-4111-8111-111111111111',
      message: 'quantum entanglement spacecraft',
    })) {
      emptyEvents.push(ev);
    }

    expect(emptyEvents.some((e) => e.type === 'retrieval_empty')).toBe(true);
    expect(emptyEvents[emptyEvents.length - 1]?.type).toBe('done');
  });
});
