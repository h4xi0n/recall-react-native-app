import type { SQLiteDatabase } from 'expo-sqlite';
import { generateUuidV4 } from '@core/utils/uuid';
import { searchMemoriesFts } from '@db/repositories/memoryRepository';
import {
  CaptureExtractionResultSchema,
  type CaptureExtractionResult,
  type ChatStreamRequest,
  type Citation,
  type DocumentUploadInput,
  type DocumentUploadResult,
  type ExtractedEvent,
  type ExtractedExpense,
  type ExtractedReminder,
  type HealthStatus,
  type SSEEvent,
} from './schemas';
import type { CaptureExtractionInput, IAiService } from './types';

export interface MockAiAdapterOptions {
  readonly db?: SQLiteDatabase;
  readonly nowMs?: () => number;
  readonly stepDelayMs?: number;
}

const CURRENCY_SYMBOL_MAP: Readonly<Record<string, string>> = {
  $: 'USD',
  '₹': 'INR',
  '€': 'EUR',
  '£': 'GBP',
};

const CURRENCY_WORD_MAP: Readonly<Record<string, string>> = {
  dollar: 'USD',
  dollars: 'USD',
  usd: 'USD',
  rupee: 'INR',
  rupees: 'INR',
  inr: 'INR',
  euro: 'EUR',
  euros: 'EUR',
  eur: 'EUR',
  pound: 'GBP',
  pounds: 'GBP',
  gbp: 'GBP',
};

function parseDecimalToMinorUnits(rawNumber: string): number {
  const cleaned = rawNumber.replace(/,/g, '').trim();
  const [wholePart = '0', fracPart = ''] = cleaned.split('.');
  const whole = Number.parseInt(wholePart, 10);
  if (Number.isNaN(whole) || whole < 0) {
    return 0;
  }
  const paddedFrac = (fracPart + '00').slice(0, 2);
  const minor = Number.parseInt(paddedFrac, 10);
  return whole * 100 + (Number.isNaN(minor) ? 0 : minor);
}

function inferExpenseCategory(
  text: string,
): ExtractedExpense['category'] {
  const lower = text.toLowerCase();
  if (/\b(coffee|latte|cafe|restaurant|dinner|lunch|food|pizza|burger|croissant|bakery|grocery)\b/.test(lower)) {
    return 'food';
  }
  if (/\b(uber|lyft|taxi|flight|airline|airport|hotel|train|metro|fuel|gas|parking)\b/.test(lower)) {
    return 'travel';
  }
  if (/\b(aws|github|openai|vercel|saas|software|subscription|cloud|hosting)\b/.test(lower)) {
    return 'software';
  }
  if (/\b(electric|water|internet|wifi|utility|phone|mobile|bill)\b/.test(lower)) {
    return 'utilities';
  }
  if (/\b(amazon|store|mart|shop|mall|order|purchase)\b/.test(lower)) {
    return 'shopping';
  }
  return 'other';
}

function toTitleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function extractIsoDateTimeFromText(
  text: string,
  referenceIso: string,
): { iso: string; hasExplicitTime: boolean } {
  const refDate = new Date(referenceIso);
  const safeRef = Number.isNaN(refDate.getTime()) ? new Date('2026-12-15T00:00:00.000Z') : refDate;

  // Match YYYY-MM-DD HH:MM(:SS)?
  const isoDateTimeMatch = text.match(
    /\b(\d{4}-\d{2}-\d{2})[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?\b/i,
  );
  if (isoDateTimeMatch) {
    const [, dateStr, rawHour, minStr, secStr, ampm] = isoDateTimeMatch;
    let hour = Number.parseInt(rawHour ?? '0', 10);
    if (ampm?.toLowerCase() === 'pm' && hour < 12) hour += 12;
    if (ampm?.toLowerCase() === 'am' && hour === 12) hour = 0;
    const hh = String(hour).padStart(2, '0');
    const mm = (minStr ?? '00').padStart(2, '0');
    const ss = (secStr ?? '00').padStart(2, '0');
    return { iso: `${dateStr}T${hh}:${mm}:${ss}.000Z`, hasExplicitTime: true };
  }

  // Match YYYY-MM-DD with optional "at HH(:MM)? am/pm"
  const isoDateOnlyMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const timeMatch = text.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);

  if (isoDateOnlyMatch) {
    const dateStr = isoDateOnlyMatch[1]!;
    if (timeMatch) {
      let hour = Number.parseInt(timeMatch[1] ?? '9', 10);
      const min = (timeMatch[2] ?? '00').padStart(2, '0');
      const ampm = timeMatch[3]?.toLowerCase();
      if (ampm === 'pm' && hour < 12) hour += 12;
      if (ampm === 'am' && hour === 12) hour = 0;
      return {
        iso: `${dateStr}T${String(hour).padStart(2, '0')}:${min}:00.000Z`,
        hasExplicitTime: true,
      };
    }
    return { iso: `${dateStr}T00:00:00.000Z`, hasExplicitTime: false };
  }

  // Relative day resolution: tomorrow, monday..sunday
  const target = new Date(safeRef.getTime());
  const lower = text.toLowerCase();
  let matchedRelative = false;

  if (/\btomorrow\b/.test(lower)) {
    target.setUTCDate(target.getUTCDate() + 1);
    matchedRelative = true;
  } else {
    const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    for (let idx = 0; idx < dayNames.length; idx += 1) {
      if (new RegExp(`\\b${dayNames[idx]}\\b`, 'i').test(lower)) {
        const currentDay = target.getUTCDay();
        const delta = (idx - currentDay + 7) % 7 || 7;
        target.setUTCDate(target.getUTCDate() + delta);
        matchedRelative = true;
        break;
      }
    }
  }

  if (timeMatch) {
    let hour = Number.parseInt(timeMatch[1] ?? '9', 10);
    const min = (timeMatch[2] ?? '00').padStart(2, '0');
    const ampm = timeMatch[3]?.toLowerCase();
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    target.setUTCHours(hour, Number.parseInt(min, 10), 0, 0);
    return { iso: target.toISOString(), hasExplicitTime: true };
  }

  if (matchedRelative) {
    target.setUTCHours(9, 0, 0, 0);
    return { iso: target.toISOString(), hasExplicitTime: false };
  }

  return { iso: safeRef.toISOString(), hasExplicitTime: false };
}

function extractExpenses(
  rawText: string,
  referenceIso: string,
): ExtractedExpense[] {
  const isAmbiguous = /\b(blurry|illegible|unclear|unreadable)\b|\?{2,}/i.test(rawText);

  // Match symbol-prefixed money like $12.54, ₹499.00, €24.90, £15.00
  const symbolMoneyRegex = /([$₹€£])\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/g;
  // Match word-suffixed money like "42 dollars", "500 INR"
  const wordMoneyRegex = /\b(\d+(?:\.\d{1,2})?)\s*(dollars?|usd|rupees?|inr|euros?|eur|pounds?|gbp)\b/gi;

  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  let totalMinor: number | null = null;
  let taxMinor: number | null = null;
  let currency = 'USD';

  // Look for explicit TOTAL / GRAND TOTAL / AMOUNT line first
  for (const line of lines) {
    const isTotalLine = /\b(total|grand\s+total|amount\s+due|paid)\b/i.test(line) && !/\bsubtotal\b/i.test(line);
    const isTaxLine = /\b(tax|gst|vat)\b/i.test(line);

    const match = symbolMoneyRegex.exec(line);
    symbolMoneyRegex.lastIndex = 0;
    if (match) {
      const sym = match[1]!;
      const numStr = match[2]!;
      currency = CURRENCY_SYMBOL_MAP[sym] ?? 'USD';
      const minor = parseDecimalToMinorUnits(numStr);
      if (isTotalLine) {
        totalMinor = minor;
      } else if (isTaxLine && taxMinor === null) {
        taxMinor = minor;
      }
    }
  }

  // Fallback: take largest symbol money amount if no explicit TOTAL line
  if (totalMinor === null) {
    let maxMinor = -1;
    let match: RegExpExecArray | null;
    while ((match = symbolMoneyRegex.exec(rawText)) !== null) {
      const minor = parseDecimalToMinorUnits(match[2]!);
      if (minor > maxMinor) {
        maxMinor = minor;
        currency = CURRENCY_SYMBOL_MAP[match[1]!] ?? 'USD';
      }
    }
    if (maxMinor >= 0) {
      totalMinor = maxMinor;
    }
  }

  // Fallback: word-based currency (e.g. "spent 42 dollars on Uber")
  if (totalMinor === null) {
    const wordMatch = wordMoneyRegex.exec(rawText);
    if (wordMatch) {
      totalMinor = parseDecimalToMinorUnits(wordMatch[1]!);
      currency = CURRENCY_WORD_MAP[wordMatch[2]!.toLowerCase()] ?? 'USD';
    }
  }

  if (totalMinor === null) {
    return [];
  }

  // Merchant extraction
  let merchant = 'Unknown Merchant';
  const spentOnMatch = rawText.match(/\b(?:on|at|to)\s+([A-Z][A-Za-z0-9&' -]{1,30})/);
  if (lines.length > 1 && lines[0] && !/^\d/.test(lines[0]) && !/[$₹€£]/.test(lines[0])) {
    const cleanedFirstLine = lines[0].replace(/#\d+.*$/, '').trim();
    if (cleanedFirstLine.length > 0) {
      merchant = /^[A-Z0-9\s&'-]+$/.test(cleanedFirstLine)
        ? toTitleCase(cleanedFirstLine)
        : cleanedFirstLine;
    }
  } else if (spentOnMatch && spentOnMatch[1]) {
    merchant = spentOnMatch[1].replace(/\b(to|the|for|before|after)\b.*$/i, '').trim() || merchant;
  }

  // Payment method extraction (e.g., VISA ****4242, UPI)
  const paymentMatch = rawText.match(
    /\b((?:VISA|MASTERCARD|AMEX|CARD)\s*\*{2,4}\d{4}|UPI(?:\s*[A-Za-z0-9@._-]+)?)\b/i,
  );
  const paymentMethod = paymentMatch ? paymentMatch[1]!.trim() : null;

  const { iso: transactionAt } = extractIsoDateTimeFromText(rawText, referenceIso);

  let confidence = 0.94;
  if (isAmbiguous || merchant === 'Unknown Merchant') {
    confidence = 0.58;
  } else if (taxMinor === null && lines.length === 1) {
    confidence = 0.88;
  }

  return [
    {
      merchant,
      amount_minor: totalMinor,
      currency,
      tax_minor: taxMinor,
      category: inferExpenseCategory(rawText),
      payment_method: paymentMethod,
      transaction_at: transactionAt,
      confidence,
    },
  ];
}

function extractReminders(
  rawText: string,
  referenceIso: string,
): ExtractedReminder[] {
  const reminderTrigger =
    /\b(remind\s+me\s+to|don't\s+forget\s+to|todo:|need\s+to|remember\s+to)\b/i;
  if (!reminderTrigger.test(rawText)) {
    return [];
  }

  const afterTrigger = rawText
    .replace(/^.*?\b(?:remind\s+me\s+to|don't\s+forget\s+to|todo:|need\s+to|remember\s+to)\s+/i, '')
    .split(/[,.;]|\balso\b/i)[0]
    ?.trim();

  const cleanedTitle = (afterTrigger && afterTrigger.length > 0 ? afterTrigger : rawText)
    .replace(/\b(?:before|by|on|at)\s+(?:tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2}).*$/i, '')
    .trim()
    .slice(0, 160);

  const title = cleanedTitle.length > 0
    ? cleanedTitle.charAt(0).toUpperCase() + cleanedTitle.slice(1)
    : 'Follow-up reminder';

  const hasDeadline = /\b(tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2}|\d{1,2}(?::\d{2})?\s*(?:am|pm))\b/i.test(rawText);
  const dueAt = hasDeadline
    ? extractIsoDateTimeFromText(rawText, referenceIso).iso
    : null;

  const isHighPriority = /\b(urgent|asap|before|deadline|invoice|important)\b/i.test(rawText);

  return [
    {
      title,
      notes: 'Extracted locally by Recall AI',
      due_at: dueAt,
      recurrence_rule: null,
      priority: isHighPriority ? 'high' : 'normal',
    },
  ];
}

function extractEvents(
  rawText: string,
  referenceIso: string,
): ExtractedEvent[] {
  const isEventLike =
    /\b(meeting|sync|standup|dinner|lunch|conference|offsite|flight|appointment|calendar|invite|event)\b/i.test(
      rawText,
    ) && !/\b(remind\s+me|receipt|total\s*[:$₹€£])\b/i.test(rawText);

  if (!isEventLike) {
    return [];
  }

  const firstLine = rawText.split(/\r?\n/)[0]?.trim() ?? rawText.trim();
  const title = firstLine
    .replace(/\b(?:on|at|in)\s+\d{4}-\d{2}-\d{2}.*$/i, '')
    .trim()
    .slice(0, 160) || 'Scheduled Event';

  const { iso: startAt, hasExplicitTime } = extractIsoDateTimeFromText(
    rawText,
    referenceIso,
  );

  // Check for explicit end time range like "10:00am - 11:00am" or "from 10:00 to 11:30"
  let endAt: string | null = null;
  const rangeMatch = rawText.match(
    /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|to|–)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i,
  );
  if (rangeMatch) {
    let endHour = Number.parseInt(rangeMatch[2] ?? '0', 10);
    const endMin = (rangeMatch[3] ?? '00').padStart(2, '0');
    const ampm = rangeMatch[4]?.toLowerCase();
    if (ampm === 'pm' && endHour < 12) endHour += 12;
    if (ampm === 'am' && endHour === 12) endHour = 0;
    const datePrefix = startAt.slice(0, 10);
    endAt = `${datePrefix}T${String(endHour).padStart(2, '0')}:${endMin}:00.000Z`;
  }

  const locationMatch = rawText.match(
    /\b(?:location|venue|room|at|in)\s*[:\-]?\s*([A-Z][A-Za-z0-9\s,.-]{2,40})/,
  );
  const location = locationMatch ? locationMatch[1]!.trim() : null;

  const emailMatches = rawText.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];

  return [
    {
      title,
      location,
      start_at: startAt,
      end_at: endAt,
      is_all_day: !hasExplicitTime,
      attendees: Array.from(new Set(emailMatches)),
    },
  ];
}

function buildTags(
  rawText: string,
  category: CaptureExtractionResult['category'],
): string[] {
  const tags = new Set<string>([category]);
  const keywords = [
    'coffee',
    'receipt',
    'travel',
    'uber',
    'invoice',
    'aws',
    'meeting',
    'tax',
    'food',
  ];
  const lower = rawText.toLowerCase();
  for (const kw of keywords) {
    if (lower.includes(kw)) {
      tags.add(kw);
    }
    if (tags.size >= 8) break;
  }
  return Array.from(tags).slice(0, 8);
}

/**
 * Deterministic local heuristic/regex extractor for receipts, voice notes, and events.
 * Zero network calls, <100ms latency, strict Zod CaptureExtractionResult compliance.
 */
export function extractCaptureInsightsDeterministic(
  input: CaptureExtractionInput,
  referenceIsoFallback?: string,
): CaptureExtractionResult {
  const referenceIso =
    input.referenceTimestampIso ?? referenceIsoFallback ?? new Date().toISOString();
  const rawText = input.rawText.trim();

  const expenses = extractExpenses(rawText, referenceIso);
  const reminders = extractReminders(rawText, referenceIso);
  const events = extractEvents(rawText, referenceIso);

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

  let title = rawText.split(/\r?\n/)[0]?.trim() || 'Captured Memory';
  if (category === 'expense' && expenses[0] && expenses[0].merchant !== 'Unknown Merchant') {
    title = `${expenses[0].merchant} Receipt`;
  } else if (category === 'reminder' && reminders[0]) {
    title = reminders[0].title;
  } else if (category === 'event' && events[0]) {
    title = events[0].title;
  }
  title = title.slice(0, 120);

  const summary =
    rawText.replace(/\s+/g, ' ').slice(0, 397) +
    (rawText.length > 397 ? '...' : '');

  const candidate: CaptureExtractionResult = {
    title: title || 'Captured Memory',
    summary: summary || title || 'Captured Memory',
    category,
    tags: buildTags(rawText, category),
    expenses,
    reminders,
    events,
  };

  return CaptureExtractionResultSchema.parse(candidate);
}

/**
 * Offline/Demo AI adapter implementing IAiService.
 * Queries local SQLite memories_fts for grounded SSE citations and runs deterministic extraction.
 */
export class MockAiAdapter implements IAiService {
  readonly mode = 'mock' as const;
  private readonly db?: SQLiteDatabase;
  private readonly nowMs: () => number;
  private readonly stepDelayMs: number;

  constructor(options: MockAiAdapterOptions = {}) {
    this.db = options.db;
    this.nowMs = options.nowMs ?? (() => Date.now());
    this.stepDelayMs = options.stepDelayMs ?? 0;
  }

  async checkHealth(): Promise<HealthStatus> {
    let indexedDocs = 0;
    if (this.db) {
      const row = await this.db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) AS count FROM memories WHERE is_archived = 0;',
      );
      indexedDocs = row?.count ?? 0;
    }

    return {
      ok: true,
      provider: 'mock-local',
      indexedDocs,
      indexedChunks: indexedDocs,
    };
  }

  async *streamChat(
    req: ChatStreamRequest,
    signal?: AbortSignal,
  ): AsyncIterable<SSEEvent> {
    if (signal?.aborted) {
      const err = new Error('Mock chat stream aborted.');
      err.name = 'AbortError';
      throw err;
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

    if (this.stepDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.stepDelayMs));
    }

    if (matches.length === 0) {
      yield {
        type: 'retrieval_empty',
        data: { reason: 'no_local_fts_matches' },
      };

      const fallbackText =
        'No matching memories were found in your local Recall store for that query.';
      yield {
        type: 'token',
        data: { delta: fallbackText },
      };
      yield { type: 'done', data: {} };
      return;
    }

    yield {
      type: 'step',
      data: {
        stepType: 'synthesis',
        label: `Synthesizing answer from ${matches.length} local memor${matches.length === 1 ? 'y' : 'ies'}`,
      },
    };

    const citations: Citation[] = matches.map((m, idx) => ({
      aurxDocumentId: m.memory.aurxDocumentId ?? null,
      memoryId: m.memory.id,
      epistemicTier: idx === 0 ? 'verified' : 'evidence_backed',
      score: Math.max(0.65, Math.min(0.99, 0.95 - idx * 0.05)),
      filePath: `memory://${m.memory.id}`,
      startLine: 1,
      endLine: 1,
      excerpt: m.memory.summary || m.memory.body.slice(0, 180),
    }));

    const summaryLines = matches
      .slice(0, 3)
      .map((m, idx) => `- **${m.memory.title}** [${idx + 1}]: ${m.memory.summary}`)
      .join('\n');

    const responseText = `Here is what I found in your memories:\n${summaryLines}`;
    const chunks = responseText.match(/.{1,32}/gs) ?? [responseText];

    for (const delta of chunks) {
      if (signal?.aborted) {
        const err = new Error('Mock chat stream aborted.');
        err.name = 'AbortError';
        throw err;
      }
      yield {
        type: 'token',
        data: { delta },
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
      id: generateUuidV4(),
      filename: doc.filename,
      status: 'indexed',
      createdAt: new Date(this.nowMs()).toISOString(),
    };
  }

  async deleteDocument(): Promise<void> {
    return;
  }

  async extractCaptureInsights(
    input: CaptureExtractionInput,
  ): Promise<CaptureExtractionResult> {
    return extractCaptureInsightsDeterministic(
      input,
      new Date(this.nowMs()).toISOString(),
    );
  }
}
