import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import {
  addShareIntentListener,
  consumeInitialShareIntent,
  mapShareIntentToCaptureParams,
  parseShareIntentPayload,
} from '../src';

jest.mock('expo-modules-core', () => ({
  requireOptionalNativeModule: jest.fn(),
}));

const mockedRequireOptionalNativeModule = requireOptionalNativeModule as jest.MockedFunction<
  typeof requireOptionalNativeModule
>;

describe('recall-android-capture', () => {
  const originalOs = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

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
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });

    await expect(consumeInitialShareIntent()).resolves.toBeNull();
    const sub = addShareIntentListener(() => undefined);
    expect(() => sub.remove()).not.toThrow();
    expect(mockedRequireOptionalNativeModule).not.toHaveBeenCalled();
  });

  it('consumes initial share intent via requireOptionalNativeModule on Android', async () => {
    const consumeMock = jest.fn(async () => ({
      kind: 'text',
      sharedText: 'Shared note from Android',
      sharedMimeType: 'text/plain',
    }));
    mockedRequireOptionalNativeModule.mockReturnValue({
      consumeInitialShareIntent: consumeMock,
      addListener: jest.fn(),
    });

    const result = await consumeInitialShareIntent();
    expect(mockedRequireOptionalNativeModule).toHaveBeenCalledWith('RecallCaptureModule');
    expect(consumeMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      kind: 'text',
      sharedText: 'Shared note from Android',
      sharedMimeType: 'text/plain',
    });
  });

  it('returns null when native module is absent, returns invalid data, or throws', async () => {
    mockedRequireOptionalNativeModule.mockReturnValue(null);
    await expect(consumeInitialShareIntent()).resolves.toBeNull();

    mockedRequireOptionalNativeModule.mockReturnValue({
      consumeInitialShareIntent: jest.fn(async () => ({
        kind: 'image',
        sharedMediaUri: 'javascript:alert(1)',
      })),
    });
    await expect(consumeInitialShareIntent()).resolves.toBeNull();

    mockedRequireOptionalNativeModule.mockReturnValue({
      consumeInitialShareIntent: jest.fn(async () => {
        throw new Error('bridge error');
      }),
    });
    await expect(consumeInitialShareIntent()).resolves.toBeNull();
  });

  it('subscribes to onShareIntentReceived directly on the Expo native module', () => {
    const removeMock = jest.fn();
    let capturedCallback: ((payload: unknown) => void) | undefined;
    const addListenerMock = jest.fn(
      (_event: string, callback: (payload: unknown) => void) => {
        capturedCallback = callback;
        return { remove: removeMock };
      },
    );
    mockedRequireOptionalNativeModule.mockReturnValue({
      addListener: addListenerMock,
    });

    const received: unknown[] = [];
    const subscription = addShareIntentListener((payload) => {
      received.push(payload);
    });

    expect(mockedRequireOptionalNativeModule).toHaveBeenCalledWith('RecallCaptureModule');
    expect(addListenerMock).toHaveBeenCalledWith('onShareIntentReceived', expect.any(Function));

    capturedCallback?.({
      kind: 'image',
      sharedMediaUri: 'javascript:alert(1)',
    });
    expect(received).toHaveLength(0);

    capturedCallback?.({
      kind: 'document',
      sharedMediaUri: 'content://downloads/public_downloads/7',
      sharedMimeType: 'application/pdf',
    });
    expect(received).toEqual([
      {
        kind: 'document',
        sharedMediaUri: 'content://downloads/public_downloads/7',
        sharedMimeType: 'application/pdf',
      },
    ]);

    subscription.remove();
    expect(removeMock).toHaveBeenCalledTimes(1);
  });

  it('returns a no-op subscription when native module is unavailable on Android', () => {
    mockedRequireOptionalNativeModule.mockReturnValue(null);
    const subscription = addShareIntentListener(() => undefined);
    expect(() => subscription.remove()).not.toThrow();
  });
});
