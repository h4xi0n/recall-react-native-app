import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';
import { Platform } from 'react-native';
import { z } from 'zod';
import type { CaptureMode } from '../../../src/store/slices/captureSlice';

const ALLOWED_URI_SCHEMES = new Set(['content:', 'file:', 'http:', 'https:']);

function isSafeUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    return ALLOWED_URI_SCHEMES.has(parsed.protocol.toLowerCase());
  } catch {
    return false;
  }
}

/** Zod schema validating Android `ACTION_SEND` / `ACTION_SEND_MULTIPLE` payloads and URI schemes. */
export const ShareIntentPayloadSchema = z
  .object({
    kind: z.enum(['text', 'image', 'document']),
    sharedText: z.string().max(50_000).optional(),
    sharedMediaUri: z
      .string()
      .refine(isSafeUri, { message: 'Unsupported or malformed media URI scheme' })
      .optional(),
    sharedMimeType: z.string().max(128).optional(),
    sharedFileName: z.string().max(255).optional(),
    receivedAt: z.number().int().nonnegative().optional(),
  })
  .refine(
    (val) =>
      (typeof val.sharedText === 'string' && val.sharedText.trim().length > 0) ||
      (typeof val.sharedMediaUri === 'string' && val.sharedMediaUri.length > 0),
    { message: 'ShareIntentPayload must include sharedText or sharedMediaUri' },
  );

export type ShareIntentPayload = z.infer<typeof ShareIntentPayloadSchema>;

export interface ShareCaptureNavigationParams {
  readonly initialMode: CaptureMode;
  readonly sharedText?: string;
  readonly sharedMediaUri?: string;
  readonly sharedMimeType?: string;
  readonly sharedFileName?: string;
}

export interface ShareIntentSubscription {
  remove: () => void;
}

interface NativeRecallCaptureModule {
  consumeInitialShareIntent?: () => Promise<unknown>;
  addListener?: (
    eventName: typeof SHARE_INTENT_EVENT,
    listener: (payload: unknown) => void,
  ) => EventSubscription;
}

const SHARE_INTENT_EVENT = 'onShareIntentReceived';

function getNativeModule(): NativeRecallCaptureModule | null {
  if (Platform.OS !== 'android') {
    return null;
  }
  return requireOptionalNativeModule<NativeRecallCaptureModule>('RecallCaptureModule');
}

/** Safely parses and validates a raw native share-intent payload; returns `null` if invalid. */
export function parseShareIntentPayload(raw: unknown): ShareIntentPayload | null {
  const parsed = ShareIntentPayloadSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Maps a validated `ShareIntentPayload` into `UniversalCaptureModal` route parameters. */
export function mapShareIntentToCaptureParams(
  payload: ShareIntentPayload,
): ShareCaptureNavigationParams {
  let initialMode: CaptureMode = 'note';
  if (payload.kind === 'image') {
    initialMode = 'camera';
  } else if (payload.kind === 'document') {
    initialMode = 'file';
  } else if (payload.sharedMimeType?.startsWith('audio/')) {
    initialMode = 'voice';
  }

  return {
    initialMode,
    sharedText: payload.sharedText,
    sharedMediaUri: payload.sharedMediaUri,
    sharedMimeType: payload.sharedMimeType,
    sharedFileName: payload.sharedFileName,
  };
}

/** Consumes any pending cold-start Android share payload; resolves to `null` on non-Android platforms. */
export async function consumeInitialShareIntent(): Promise<ShareIntentPayload | null> {
  const nativeMod = getNativeModule();
  if (!nativeMod?.consumeInitialShareIntent) {
    return null;
  }
  try {
    const raw = await nativeMod.consumeInitialShareIntent();
    return parseShareIntentPayload(raw);
  } catch {
    return null;
  }
}

/** Subscribes to warm-start Android share-intent events; returns a no-op subscription on non-Android platforms. */
export function addShareIntentListener(
  listener: (payload: ShareIntentPayload) => void,
): ShareIntentSubscription {
  const nativeMod = getNativeModule();
  if (!nativeMod || typeof nativeMod.addListener !== 'function') {
    return { remove: () => undefined };
  }

  const subscription = nativeMod.addListener(SHARE_INTENT_EVENT, (raw: unknown) => {
    const validated = parseShareIntentPayload(raw);
    if (validated) {
      listener(validated);
    }
  });

  return {
    remove: () => {
      subscription.remove();
    },
  };
}
