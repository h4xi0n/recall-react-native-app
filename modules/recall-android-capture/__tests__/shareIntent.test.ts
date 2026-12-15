import { Platform } from 'react-native';
import { createNavigationDebounce } from '../../../src/app/navigation/navigationGuard';
import {
  __setRecallCaptureNativeModuleForTest,
  addShareIntentListener,
  consumeInitialShareIntent,
  mapShareIntentToCaptureParams,
  parseShareIntentPayload,
} from '../src';

describe('recall-android-capture Share Intent (Test #15)', () => {
  const originalPlatformOs = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalPlatformOs,
    });
    __setRecallCaptureNativeModuleForTest(undefined);
  });

  describe('ShareIntentPayload Zod validation', () => {
    it('validates ACTION_SEND text/plain URL payloads', () => {
      const payload = parseShareIntentPayload({
        action: 'ACTION_SEND',
        mimeType: 'text/plain',
        text: 'https://aurx.ai/docs/architecture',
        subject: 'Architecture Docs',
        items: [],
        receivedAt: 1734230000000,
      });

      expect(payload).not.toBeNull();
      expect(payload?.action).toBe('ACTION_SEND');
      expect(payload?.text).toBe('https://aurx.ai/docs/architecture');

      if (payload) {
        const params = mapShareIntentToCaptureParams(payload);
        expect(params).toEqual({
          initialMode: 'note',
          sharedText: 'Architecture Docs\n\nhttps://aurx.ai/docs/architecture',
        });
      }
    });

    it('validates ACTION_SEND image/* and application/pdf payloads', () => {
      const imagePayload = parseShareIntentPayload({
        action: 'ACTION_SEND',
        mimeType: 'image/jpeg',
        text: null,
        items: [
          {
            uri: 'file:///data/user/0/com.recallai.app/cache/recall_share/receipt.jpg',
            mimeType: 'image/jpeg',
            fileName: 'receipt.jpg',
            sizeBytes: 24576,
          },
        ],
        receivedAt: 1734230001000,
      });

      expect(imagePayload).not.toBeNull();
      expect(imagePayload?.items).toHaveLength(1);

      if (imagePayload) {
        expect(mapShareIntentToCaptureParams(imagePayload)).toEqual({
          initialMode: 'file',
          sharedText: undefined,
          sharedMediaUri:
            'file:///data/user/0/com.recallai.app/cache/recall_share/receipt.jpg',
          sharedMimeType: 'image/jpeg',
          sharedFileName: 'receipt.jpg',
        });
      }

      const pdfMultiplePayload = parseShareIntentPayload({
        action: 'ACTION_SEND_MULTIPLE',
        mimeType: 'application/pdf',
        text: 'Quarterly invoices',
        items: [
          {
            uri: 'content://com.android.providers.downloads.documents/document/42',
            mimeType: 'application/pdf',
            fileName: 'q4-invoice.pdf',
          },
          {
            uri: 'file:///data/user/0/com.recallai.app/cache/recall_share/q4-summary.pdf',
            mimeType: 'application/pdf',
            fileName: 'q4-summary.pdf',
          },
        ],
        receivedAt: 1734230002000,
      });

      expect(pdfMultiplePayload).not.toBeNull();
      expect(pdfMultiplePayload?.action).toBe('ACTION_SEND_MULTIPLE');
      expect(pdfMultiplePayload?.items).toHaveLength(2);
    });

    it('rejects malformed URIs, disallowed schemes, path traversal, and empty payloads', () => {
      expect(
        parseShareIntentPayload({
          action: 'ACTION_SEND',
          mimeType: 'image/png',
          items: [{ uri: 'javascript:alert(1)', mimeType: 'image/png' }],
          receivedAt: 1734230003000,
        }),
      ).toBeNull();

      expect(
        parseShareIntentPayload({
          action: 'ACTION_SEND',
          mimeType: 'application/pdf',
          items: [
            {
              uri: 'file:///data/user/0/com.recallai.app/cache/../../etc/passwd',
              mimeType: 'application/pdf',
            },
          ],
          receivedAt: 1734230003000,
        }),
      ).toBeNull();

      expect(
        parseShareIntentPayload({
          action: 'ACTION_SEND',
          mimeType: 'text/plain',
          text: '   ',
          items: [],
          receivedAt: 1734230003000,
        }),
      ).toBeNull();

      expect(
        parseShareIntentPayload({
          action: 'ACTION_VIEW',
          mimeType: 'text/plain',
          text: 'hello',
          items: [],
          receivedAt: 1734230003000,
        }),
      ).toBeNull();
    });
  });

  describe('Platform no-op fallback & Android native bridge', () => {
    it.each(['ios', 'web'] as const)(
      'resolves cleanly as a no-op on %s',
      async (platform) => {
        Object.defineProperty(Platform, 'OS', {
          configurable: true,
          value: platform,
        });

        const initial = await consumeInitialShareIntent();
        expect(initial).toBeNull();

        const listener = jest.fn();
        const sub = addShareIntentListener(listener);
        expect(typeof sub.remove).toBe('function');
        expect(() => sub.remove()).not.toThrow();
        expect(listener).not.toHaveBeenCalled();
      },
    );

    it('falls back cleanly on Android when native module is unavailable (e.g., Expo Go)', async () => {
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: 'android',
      });
      __setRecallCaptureNativeModuleForTest(null);

      await expect(consumeInitialShareIntent()).resolves.toBeNull();
      const sub = addShareIntentListener(jest.fn());
      expect(() => sub.remove()).not.toThrow();
    });

    it('validates native Android initial payload and listener events', async () => {
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: 'android',
      });

      const listenerHolder: { fn: ((event: unknown) => void) | null } = {
        fn: null,
      };
      const removeSpy = jest.fn();

      __setRecallCaptureNativeModuleForTest({
        consumeInitialShareIntent: jest.fn(async () => ({
          action: 'ACTION_SEND',
          mimeType: 'text/plain',
          text: 'Shared from Chrome',
          items: [],
          receivedAt: 1734230004000,
        })),
        addListener: jest.fn((_eventName, cb) => {
          listenerHolder.fn = cb;
          return { remove: removeSpy };
        }),
      });

      const initial = await consumeInitialShareIntent();
      expect(initial?.text).toBe('Shared from Chrome');

      const onShare = jest.fn();
      const sub = addShareIntentListener(onShare);

      listenerHolder.fn?.({
        action: 'ACTION_SEND',
        mimeType: 'image/png',
        items: [{ uri: 'data:image/png;base64,abc', mimeType: 'image/png' }],
        receivedAt: 1734230005000,
      });
      expect(onShare).not.toHaveBeenCalled();

      listenerHolder.fn?.({
        action: 'ACTION_SEND',
        mimeType: 'application/pdf',
        items: [
          {
            uri: 'file:///data/user/0/com.recallai.app/cache/recall_share/doc.pdf',
            mimeType: 'application/pdf',
            fileName: 'doc.pdf',
          },
        ],
        receivedAt: 1734230006000,
      });
      expect(onShare).toHaveBeenCalledTimes(1);

      sub.remove();
      expect(removeSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('Duplicate-navigation debounce guard', () => {
    it('blocks rapid duplicate navigation to the same route within the debounce window', () => {
      const debounce = createNavigationDebounce(400);
      const navFn = jest.fn();

      expect(debounce.run('UniversalCaptureModal:note', navFn, 1000)).toBe(true);
      expect(debounce.run('UniversalCaptureModal:note', navFn, 1200)).toBe(false);
      expect(debounce.run('UniversalCaptureModal:note', navFn, 1450)).toBe(true);
      expect(debounce.run('SettingsAuth', navFn, 1500)).toBe(true);
      expect(navFn).toHaveBeenCalledTimes(3);
    });
  });
});
