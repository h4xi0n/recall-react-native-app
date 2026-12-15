import React from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { SQLiteDatabase } from 'expo-sqlite';
import { ThemeProvider } from '@core/theme/ThemeContext';
import { createTestDb } from '@db/__tests__/testDbHarness';
import { enqueueOutbox } from '@db/repositories/outboxRepository';
import { SettingsAuthScreen } from '@features/settings/screens/SettingsAuthScreen';
import {
  clearCredentials,
  getCredentials,
  setCredentials,
} from '@services/storage/secureCredentials';
import { aurxApi } from '@store/api/aurxApi';
import { createAppStore } from '@store/index';

let mockDb: SQLiteDatabase;

jest.mock('expo-sqlite', () => ({
  useSQLiteContext: () => mockDb,
}));

async function renderSettingsScreen() {
  const store = createAppStore();
  const navigation = {
    goBack: jest.fn(),
    navigate: jest.fn(),
  } as unknown as Parameters<typeof SettingsAuthScreen>[0]['navigation'];
  const route = {
    key: 'SettingsAuth',
    name: 'SettingsAuth',
  } as unknown as Parameters<typeof SettingsAuthScreen>[0]['route'];

  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, left: 0, right: 0, bottom: 34 },
      }}
    >
      <Provider store={store}>
        <ThemeProvider>
          <SettingsAuthScreen navigation={navigation} route={route} />
        </ThemeProvider>
      </Provider>
    </SafeAreaProvider>,
  );

  return { store, navigation };
}

describe('SettingsAuthScreen', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    mockDb = createTestDb();
    await clearCredentials();
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    await mockDb.closeAsync();
    jest.restoreAllMocks();
  });

  it('saves credentials to SecureStore, toggles Mock Mode and Cloud Consent, and runs live Health check', async () => {
    await setCredentials({ baseUrl: 'https://initial.test' });

    const mockFetch = jest.fn(async () => {
      return new Response(
        JSON.stringify({
          ok: true,
          provider: 'anthropic',
          indexedDocs: 5,
          indexedChunks: 20,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const { store } = await renderSettingsScreen();

    await waitFor(() => {
      expect(
        screen.getByTestId('settings-base-url-input').props.value,
      ).toBe('https://initial.test');
    });

    await fireEvent.changeText(
      screen.getByTestId('settings-base-url-input'),
      'https://aurx.test',
    );
    await fireEvent.changeText(
      screen.getByTestId('settings-auth-token-input'),
      'aurx_live_test123',
    );
    await fireEvent.changeText(
      screen.getByTestId('settings-org-id-input'),
      'org_1',
    );
    await fireEvent.changeText(
      screen.getByTestId('settings-project-id-input'),
      'proj_1',
    );

    await fireEvent.press(screen.getByTestId('settings-save-credentials-btn'));

    await screen.findByTestId('settings-save-message');
    const creds = await getCredentials();
    expect(creds.baseUrl).toBe('https://aurx.test');
    expect(creds.authToken).toBe('aurx_live_test123');
    expect(creds.orgId).toBe('org_1');
    expect(creds.projectId).toBe('proj_1');

    await fireEvent(
      screen.getByTestId('settings-mock-mode-switch'),
      'valueChange',
      false,
    );
    expect(store.getState().auth.mode).toBe('aurx');

    await fireEvent(
      screen.getByTestId('settings-cloud-consent-switch'),
      'valueChange',
      true,
    );
    expect(store.getState().auth.cloudSyncConsent).toBe(true);

    await fireEvent.press(screen.getByTestId('settings-health-check-btn'));

    const healthBanner = await screen.findByTestId('settings-health-result');
    expect(healthBanner).toBeTruthy();
    expect(store.getState().auth.connectionStatus).toBe('connected');
    await cleanup();
    store.dispatch(aurxApi.util.resetApiState());
  });

  it('displays outbox counts and flushes pending items on manual Flush press', async () => {
    await enqueueOutbox(mockDb, {
      operationType: 'extract_capture',
      entityTable: 'captures',
      entityId: 'cap-settings-1',
      payload: {
        captureId: 'cap-settings-1',
        kind: 'text',
        rawText: 'Coffee $5.00',
      },
    });

    await renderSettingsScreen();

    await waitFor(() => {
      expect(screen.getByTestId('outbox-pending-count').props.children).toBe(
        1,
      );
    });

    await fireEvent.press(screen.getByTestId('settings-outbox-flush-btn'));

    const summary = await screen.findByTestId('outbox-flush-summary');
    expect(summary).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId('outbox-pending-count').props.children).toBe(
        0,
      );
    });
  });
});
