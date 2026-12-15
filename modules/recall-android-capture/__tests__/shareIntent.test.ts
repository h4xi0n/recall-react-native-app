import { Platform } from 'react-native';
import {
  addShareIntentListener,
  consumeInitialShareIntent,
  mapShareIntentToCaptureParams,
  parseShareIntentPayload,
} from '../src';

describe('recall-android-capture', () => {
  it('validates valid text, image, and document share payloads', () => {
    const textPayload = parseShareIntentPayload({
      kind: 'text',
      sharedText: 'https://example.com/article',
      sharedMimeType: 'text/plain',
    });
    expect(textPayload).not.toBeNull();
    expect(mapShareIntentToCaptureParams(textPayload!).initialMode).toBe('note');

    const imgPayload = parseShareIntentPayload({
      kind: 'image',
      sharedMediaUri: 'content://media/external/images/media/42',
      sharedMimeType: 'image/jpeg',
    });
    expect(imgPayload).not.toBeNull();
    expect(mapShareIntentToCaptureParams(imgPayload!).initialMode).toBe('camera');

    const docPayload = parseShareIntentPayload({
      kind: 'document',
      sharedMediaUri: 'file:///storage/emulated/0/Download/invoice.pdf',
      sharedMimeType: 'application/pdf',
      sharedFileName: 'invoice.pdf',
    });
    expect(docPayload).not.toBeNull();
    expect(mapShareIntentToCaptureParams(docPayload!).initialMode).toBe('file');
  });

  it('rejects malformed URIs, unsafe schemes, and empty payloads', () => {
    expect(
      parseShareIntentPayload({
        kind: 'image',
        sharedMediaUri: 'javascript:alert(1)',
      }),
    ).toBeNull();

    expect(
      parseShareIntentPayload({
        kind: 'text',
        sharedText: '   ',
      }),
    ).toBeNull();
  });

  it('resolves cleanly as a no-op on non-Android platforms', async () => {
    const originalOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });

    try {
      await expect(consumeInitialShareIntent()).resolves.toBeNull();
      const sub = addShareIntentListener(() => undefined);
      expect(() => sub.remove()).not.toThrow();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
    }
  });
});
