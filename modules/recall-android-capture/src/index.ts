import { Platform } from 'react-native';
import { z } from 'zod';

const ALLOWED_MEDIA_SCHEMES = new Set(['file:', 'content:']);
const ALLOWED_MIME_TYPE_REGEX = /^[a-z0-9!#$&^_.+-]+\/([a-z0-9!#$&^_.+-]+|\*)$/i;
const MAX_SHARED_TEXT_LENGTH = 50_000;

function isSafeMediaUri(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes('..')) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return ALLOWED_MEDIA_SCHEMES.has(parsed.protocol.toLowerCase());
  } catch {
    return false;
  }
}

export const SharedMediaItemSchema = z
  .object({
    uri: z
      .string()
      .min(1)
      .refine(isSafeMediaUri, {
        message: 'Media URI must use a valid file:// or content:// scheme without path traversal',
      }),
    mimeType: z
      .string()
      .min(1)
      .regex(ALLOWED_MIME_TYPE_REGEX, 'Invalid MIME type format'),
    fileName: z.string().min(1).max(255).optional(),
    sizeBytes: z.number().int().nonnegative().optional(),
  })
  .strict();

export type SharedMediaItem = z.infer<typeof SharedMediaItemSchema>;

export const ShareIntentActionSchema = z.enum(['ACTION_SEND', 'ACTION_SEND_MULTIPLE']);
export type ShareIntentAction = z.infer<typeof ShareIntentActionSchema>;

export const ShareIntentPayloadSchema = z
  .object({
    action: ShareIntentActionSchema,
    mimeType: z
      .string()
      .min(1)
      .regex(ALLOWED_MIME_TYPE_REGEX, 'Invalid MIME type format'),
    text: z.string().max(MAX_SHARED_TEXT_LENGTH).nullable().optional(),
    subject: z.string().max(500).nullable().optional(),
    items: z.array(SharedMediaItemSchema).max(20).default([]),
    receivedAt: z.number().int().nonnegative(),
  })
  .strict()
  .refine(
    (payload) =>
      (typeof payload.text === 'string' && payload.text.trim().length > 0) ||
      payload.items.length > 0,
    {
      message: 'ShareIntentPayload must contain non-empty text or at least one shared media item',
    },
  );

export type ShareIntentPayload = z.infer<typeof ShareIntentPayloadSchema>;

export interface ShareIntentSubscription {
  remove: () => void;
}

export interface RecallCaptureNativeModule {
  consumeInitialShareIntent: () => Promise<unknown>;
  addListener?: (
    eventName: string,
    listener: (event: unknown) => void,
  ) => ShareIntentSubscription;
}

export interface CapturePrefillParams {
  readonly initialMode: 'note' | 'file';
  readonly sharedText?: string;
  readonly sharedMediaUri?: string;
  readonly sharedMimeType?: string;
  readonly sharedFileName?: string;
}

export function parseShareIntentPayload(raw: unknown): ShareIntentPayload | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const parsed = ShareIntentPayloadSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function mapShareIntentToCaptureParams(
  payload: ShareIntentPayload,
): CapturePrefillParams {
  const firstItem = payload.items[0];
  const combinedText = [payload.subject?.trim(), payload.text?.trim()]
    .filter((part): part is string => Boolean(part && part.length > 0))
    .join('\n\n');

  if (firstItem) {
    return {
      initialMode: 'file',
      sharedText: combinedText || undefined,
      sharedMediaUri: firstItem.uri,
      sharedMimeType: firstItem.mimeType,
      sharedFileName: firstItem.fileName,
    };
  }

  return {
    initialMode: 'note',
    sharedText: combinedText || undefined,
  };
}

let nativeModuleOverride: RecallCaptureNativeModule | null | undefined;

export function __setRecallCaptureNativeModuleForTest(
  mockModule: RecallCaptureNativeModule | null | undefined,
): void {
  nativeModuleOverride = mockModule;
}

function resolveNativeModule(): RecallCaptureNativeModule | null {
  if (nativeModuleOverride !== undefined) {
    return nativeModuleOverride;
  }
  if (Platform.OS !== 'android') {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expoCore = require('expo-modules-core') as {
      requireOptionalNativeModule?: <T>(name: string) => T | null;
      requireNativeModule?: <T>(name: string) => T;
    };
    if (typeof expoCore.requireOptionalNativeModule === 'function') {
      return expoCore.requireOptionalNativeModule<RecallCaptureNativeModule>('RecallCapture');
    }
    if (typeof expoCore.requireNativeModule === 'function') {
      return expoCore.requireNativeModule<RecallCaptureNativeModule>('RecallCapture');
    }
    return null;
  } catch {
    return null;
  }
}

export async function consumeInitialShareIntent(): Promise<ShareIntentPayload | null> {
  if (Platform.OS !== 'android') {
    return null;
  }
  const nativeModule = resolveNativeModule();
  if (!nativeModule || typeof nativeModule.consumeInitialShareIntent !== 'function') {
    return null;
  }
  try {
    const raw = await nativeModule.consumeInitialShareIntent();
    return parseShareIntentPayload(raw);
  } catch {
    return null;
  }
}

export function addShareIntentListener(
  listener: (payload: ShareIntentPayload) => void,
): ShareIntentSubscription {
  if (Platform.OS !== 'android') {
    return { remove: () => {} };
  }
  const nativeModule = resolveNativeModule();
  if (!nativeModule || typeof nativeModule.addListener !== 'function') {
    return { remove: () => {} };
  }
  try {
    const subscription = nativeModule.addListener('onShareIntent', (rawEvent: unknown) => {
      const validated = parseShareIntentPayload(rawEvent);
      if (validated) {
        listener(validated);
      }
    });
    return {
      remove: () => {
        try {
          subscription.remove();
        } catch {
          // Ignore listener teardown errors on unmounted native modules
        }
      },
    };
  } catch {
    return { remove: () => {} };
  }
}
