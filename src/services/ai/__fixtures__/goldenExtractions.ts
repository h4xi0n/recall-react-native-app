import type { CaptureExtractionInput } from '../types';

export const BLUE_BOTTLE_RECEIPT_INPUT: CaptureExtractionInput = {
  kind: 'image',
  rawText: [
    'BLUE BOTTLE COFFEE #12',
    '2026-12-14 08:42',
    'Latte Oat        $6.50',
    'Croissant        $5.00',
    'Tax              $1.04',
    'TOTAL           $12.54',
    'VISA ****4242',
  ].join('\n'),
  referenceTimestampIso: '2026-12-14T08:42:00.000Z',
};

export const INDIAN_UPI_RECEIPT_INPUT: CaptureExtractionInput = {
  kind: 'image',
  rawText: [
    'CHAI POINT BENGALURU',
    '2026-12-14 14:15',
    'Masala Chai Flask   ₹450.00',
    'GST                 ₹49.00',
    'TOTAL               ₹499.00',
    'UPI user@okicici',
  ].join('\n'),
  referenceTimestampIso: '2026-12-14T14:15:00.000Z',
};

export const AMBIGUOUS_BLURRY_RECEIPT_INPUT: CaptureExtractionInput = {
  kind: 'image',
  rawText: 'Receipt [blurry] ??? Total $19.99',
  referenceTimestampIso: '2026-12-14T10:00:00.000Z',
};

export const VOICE_NOTE_MIXED_INPUT: CaptureExtractionInput = {
  kind: 'audio',
  rawText:
    'Remind me to submit the Q4 AWS invoice before Friday 5pm, also spent 42 dollars on Uber to the airport.',
  referenceTimestampIso: '2026-12-15T09:00:00.000Z',
};

export const TIMED_EVENT_OMITTED_END_INPUT: CaptureExtractionInput = {
  kind: 'text',
  rawText:
    'Architecture Review Meeting on 2026-12-20 at 10:00am at Building 4 with alice@example.com',
  referenceTimestampIso: '2026-12-15T09:00:00.000Z',
};

export const ALL_DAY_EVENT_INPUT: CaptureExtractionInput = {
  kind: 'text',
  rawText: 'Annual Engineering Offsite on 2026-12-22 in Austin',
  referenceTimestampIso: '2026-12-15T09:00:00.000Z',
};
