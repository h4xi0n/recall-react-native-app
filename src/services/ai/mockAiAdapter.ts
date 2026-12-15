import type { SQLiteDatabase } from 'expo-sqlite';
import { generateUuidV4 } from '@core/utils/uuid';
import { searchMemoriesFts } from '@db/repositories/memoryRepository';
import {
  CaptureExtractionResultSchema,
  type CaptureExtractionResult,
  type ChatStreamRequest,
  type DocumentUploadInput,
  type DocumentUploadResult,
  type HealthStatus,
  type SseCitationItem,
} from './schemas';
import type { CaptureExtractionInput, IAiService, SSEEvent } from './types';

/** Configuration options for `MockAiAdapter`. */
export interface MockAiAdapterOptions {
  readonly db?: SQLiteDatabase;
  readonly nowMs?: () => number;
}

function detectCurrency(text: string): { code: string; factor: number } {
  if (/₹|\bINR\b|rupees?/i.test(text)) {
    return { code: 'INR', factor: 100 };
  }
  if (/€|\bEUR\b|euros?/i.test(text)) {
    return { code: 'EUR', factor: 100 };
  }
  if (/£|\bGBP\b|pounds?/i.test(text)) {
    return { code: 'GBP', factor: 100 };
  }
  return { code: 'USD', factor: 100 };
}

function parseAmountMinor(text: string, factor: number): {
  totalMinor: number | null;
  taxMinor: number | null;
} {
  const totalMatch = text.match(
    /\b(?:total|amount|paid|spent)\b[^0-9₹$€£]*[₹$€£]?\s*(\d+(?:[.,]\d{1,2})?)/i,
  );
  const symbolMatch = text.match(/[₹$€£]\s*(\d+(?:[.,]\d{1,2})?)/);
  const wordsMatch = text.match(/\b(\d+(?:[.,]\d{1,2})?)\s*(?:dollars?|usd|inr|rupees?|euros?|pounds?)\b/i);

  const rawTotal = totalMatch?.[1] ?? symbolMatch?.[1] ?? wordsMatch?.[1] ?? null;
  const taxMatch = text.match(/\btax\b[^0-9₹$€£]*[₹$€£]?\s*(\d+(?:[.,]\d{1,2})?)/i);

  const totalMinor = rawTotal
    ? Math.round(Number.parseFloat(rawTotal.replace(',', '.')) * factor)
    : null;
  const taxMinor = taxMatch?.[1]
    ? Math.round(Number.parseFloat(taxMatch[1].replace(',', '.')) * factor)
    : null;

  return { totalMinor, taxMinor };
}

function inferExpenseCategory(
  text: string,
): 'food' | 'travel' | 'software' | 'utilities' | 'shopping' | 'other' | 'uncategorized' {
  if (/coffee|latte|cafe|restaurant|dinner|lunch|food|bakery|croissant/i.test(text)) {
    return 'food';
  }
  if (/uber|lyft|taxi|flight|airline|airport|hotel|train|metro/i.test(text)) {
    return 'travel';
  }
  if (/aws|github|figma|software|cloud|subscription|saas|openai/i.test(text)) {
    return 'software';
  }
  if (/electric|water|internet|wifi|utility|phone\s+bill/i.test(text)) {
    return 'utilities';
  }
  if (/amazon|store|mall|shop|mart/i.test(text)) {
    return 'shopping';
  }
  return 'other';
}

function extractMerchant(text: string): string {
  const atMatch = text.match(/\b(?:at|on|from)\s+([A-Z][A-Za-z0-9&' -]{1,32})/);
  if (atMatch?.[1]) {
    return atMatch[1].trim();
  }
  const firstLine = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (firstLine) {
    return firstLine.replace(/[#\d]+$/g, '').trim().slice(0, 48) || 'Unknown Merchant';
  }
  return 'Unknown Merchant';
}

function resolveRelativeDueIso(text: string, refDate: Date): string | null {
  const lower = text.toLowerCase();
  const base = new Date(refDate.getTime());

  if (lower.includes('tomorrow')) {
    base.setUTCDate(base.getUTCDate() + 1);
    base.setUTCHours(17, 0, 0, 0);
    return base.toISOString();
  }
  if (lower.includes('friday')) {
    const day = base.getUTCDay();
    const daysUntilFriday = (5 - day + 7) % 7 || 7;
    base.setUTCDate(base.getUTCDate() + daysUntilFriday);
    base.setUTCHours(17, 0, 0, 0);
    return base.toISOString();
  }
  if (lower.includes('next week')) {
    base.setUTCDate(base.getUTCDate() + 7);
    base.setUTCHours(9, 0, 0, 0);
    return base.toISOString();
  }
  return null;
}

/**
 * Deterministic offline `IAiService` implementation backed by local SQLite FTS5 search
 * and heuristic regex extraction for zero-key development and testing.
 */
export class MockAiAdapter implements IAiService {
  readonly mode = 'mock' as const;
  private readonly db?: SQLiteDatabase;
  private readonly nowMs: () => number;

  constructor(options: MockAiAdapterOptions = {}) {
    this.db = options.db;
    this.nowMs = options.nowMs ?? (() => Date.now());
  }

  async checkHealth(): Promise<HealthStatus> {
    return {
      ok: true,
      provider: 'mock-local',
      indexedDocs: 0,
      indexedChunks: 0,
    };
  }

  async *streamChat(
    req: ChatStreamRequest,
    signal?: AbortSignal,
  ): AsyncIterable<SSEEvent> {
    if (signal?.aborted) {
      return;
    }

    yield {
      type: 'step',
      data: {
        stepType: 'retrieval',
        label: 'Searching local memories (FTS5)',
      },
    };

    const matches = this.db
      ? await searchMemoriesFts(this.db, req.message, {
          limit: req.topK ?? 8,
        })
      : [];

    if (signal?.aborted) {
      return;
    }

    if (matches.length === 0) {
      yield {
        type: 'retrieval_empty',
        data: { reason: 'no_local_memories_matched' },
      };

      const emptyText =
        'No matching memories were found for your query. Capture a note, receipt, or voice memo first so I can cite it.';
      yield {
        type: 'token',
        data: { delta: emptyText },
      };
      yield {
        type: 'done',
        data: {},
      };
      return;
    }

    yield {
      type: 'step',
      data: {
        stepType: 'synthesis',
        label: `Synthesizing answer from ${matches.length} local memor${matches.length === 1 ? 'y' : 'ies'}`,
      },
    };

    const citations: SseCitationItem[] = matches.map((match, idx) => ({
      memoryId: match.memory.id,
      aurxDocumentId: match.memory.aurxDocumentId,
      epistemicTier: idx === 0 ? 'verified' : 'evidence_backed',
      score: 0.88,
      filePath: `memory://${match.memory.id}`,
      startLine: 1,
      endLine: 1,
      excerpt: match.memory.summary,
    }));

    const bulletLines = matches
      .slice(0, 3)
      .map((match, idx) => `• ${match.memory.title}: ${match.memory.summary} [${idx + 1}]`);
    const responseText = `Based on your saved memories:\n\n${bulletLines.join('\n')}`;

    const chunks = responseText.match(/.{1,32}(\s|$)|\S+/g) ?? [responseText];
    for (const chunk of chunks) {
      if (signal?.aborted) {
        return;
      }
      yield {
        type: 'token',
        data: { delta: chunk },
      };
    }

    yield {
      type: 'citations',
      data: citations,
    };

    yield {
      type: 'done',
      data: {},
    };
  }

  async uploadDocument(doc: DocumentUploadInput): Promise<DocumentUploadResult> {
    return {
      id: `mock-doc-${generateUuidV4()}`,
      filename: doc.filename,
      createdAt: new Date(this.nowMs()).toISOString(),
    };
  }

  async deleteDocument(): Promise<void> {
    return;
  }

  async extractCaptureInsights(
    input: CaptureExtractionInput,
  ): Promise<CaptureExtractionResult> {
    const rawText = input.rawText.trim();
    const refTimestamp =
      input.referenceTimestampIso ?? new Date(this.nowMs()).toISOString();
    const refDate = new Date(refTimestamp);

    const { code: currency, factor } = detectCurrency(rawText);
    const { totalMinor, taxMinor } = parseAmountMinor(rawText, factor);
    const hasExpenseSignal =
      totalMinor !== null &&
      (input.kind === 'image' ||
        /total|receipt|spent|paid|tax|visa|mastercard|upi|gst|[₹$€£]/i.test(rawText));

    const hasReminderSignal =
      /\b(remind\s+me|todo|follow\s*up|submit|pay\s+bill|deadline|don't\s+forget)\b/i.test(
        rawText,
      );
    const hasEventSignal =
      /\b(meeting|invite|invitation|standup|sync|conference|appointment|flight)\b/i.test(
        rawText,
      );

    const expenses =
      hasExpenseSignal && totalMinor !== null
        ? [
            {
              merchant: extractMerchant(rawText),
              amount_minor: totalMinor,
              currency,
              tax_minor: taxMinor,
              category: inferExpenseCategory(rawText),
              payment_method:
                rawText.match(/(?:VISA|MASTERCARD|AMEX|UPI)[^\r\n]*/i)?.[0]?.trim() ??
                null,
              transaction_at: refTimestamp,
              confidence: /blurry|unclear|approx|\?/i.test(rawText) ? 0.62 : 0.92,
            },
          ]
        : [];

    const reminders = hasReminderSignal
      ? [
          {
            title:
              rawText
                .replace(/^remind\s+me\s+to\s+/i, '')
                .split(/[.,;\n]/)[0]
                ?.trim()
                .slice(0, 140) || 'Follow-up reminder',
            notes: input.sourceLabel ? `From ${input.sourceLabel}` : null,
            due_at: resolveRelativeDueIso(rawText, refDate),
            recurrence_rule: null,
            priority: /\burgent|asap|important|before\b/i.test(rawText)
              ? ('high' as const)
              : ('normal' as const),
          },
        ]
      : [];

    const events = hasEventSignal
      ? [
          {
            title:
              rawText.split(/[.\n]/)[0]?.trim().slice(0, 140) || 'Scheduled Event',
            location:
              rawText.match(/\bat\s+([A-Za-z0-9 ,.-]{2,48})/i)?.[1]?.trim() ?? null,
            start_at: resolveRelativeDueIso(rawText, refDate) ?? refTimestamp,
            end_at: null,
            is_all_day: !/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/i.test(rawText),
            attendees: [],
          },
        ]
      : [];

    let category: CaptureExtractionResult['category'] = 'note';
    if (reminders.length > 0) {
      category = 'reminder';
    } else if (expenses.length > 0) {
      category = 'expense';
    } else if (events.length > 0) {
      category = 'event';
    } else if (input.kind === 'audio') {
      category = 'voice';
    } else if (input.kind === 'document') {
      category = 'document';
    }

    const firstLine =
      rawText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0) ?? 'Captured Memory';

    const title = firstLine.slice(0, 110);
    const summary =
      rawText.length > 0 ? rawText.slice(0, 380) : 'Empty capture saved locally.';

    const tagCandidates = new Set<string>([category]);
    if (expenses.length > 0) tagCandidates.add(expenses[0]!.category);
    if (input.kind === 'audio') tagCandidates.add('voice');
    if (input.kind === 'image') tagCandidates.add('receipt');

    return CaptureExtractionResultSchema.parse({
      title,
      summary,
      category,
      tags: Array.from(tagCandidates).slice(0, 8),
      expenses,
      reminders,
      events,
    });
  }
}
