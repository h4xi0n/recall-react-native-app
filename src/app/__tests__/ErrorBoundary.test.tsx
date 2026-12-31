import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { ErrorBoundary } from '../ErrorBoundary';
import { BootstrapShell } from '../App';
import { useAppBootstrap } from '../bootstrap/useAppBootstrap';

jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

jest.mock('expo-sqlite', () => ({
  SQLiteProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('../navigation/RootNavigator', () => {
  const ReactLib = require('react');
  const { Text: RNText } = require('react-native');
  return {
    RootNavigator: () => ReactLib.createElement(RNText, { testID: 'root-navigator' }, 'Root ready'),
  };
});

jest.mock('../bootstrap/useAppBootstrap', () => ({
  useAppBootstrap: jest.fn(),
}));

const mockedUseAppBootstrap = useAppBootstrap as jest.MockedFunction<typeof useAppBootstrap>;

function FlakyChild({ shouldThrow }: { shouldThrow: boolean }): React.JSX.Element {
  if (shouldThrow) {
    throw new Error('Render explosion');
  }
  return <Text testID="healthy-child">All good</Text>;
}

describe('ErrorBoundary and BootstrapShell error handling', () => {
  const originalConsoleError = console.error;

  beforeEach(() => {
    jest.clearAllMocks();
    console.error = jest.fn();
  });

  afterAll(() => {
    console.error = originalConsoleError;
  });

  it('renders children normally when no error is thrown', async () => {
    const { getByTestId } = await render(
      <ErrorBoundary>
        <FlakyChild shouldThrow={false} />
      </ErrorBoundary>,
    );

    expect(getByTestId('healthy-child')).toBeTruthy();
  });

  it('catches render errors, calls onError, and resets when retry is pressed', async () => {
    const onError = jest.fn();
    let shouldThrow = true;

    function ToggleableChild(): React.JSX.Element {
      if (shouldThrow) {
        throw new Error('Render explosion');
      }
      return <Text testID="healthy-child">All good</Text>;
    }

    const { getByTestId, getByText } = await render(
      <ErrorBoundary onError={onError}>
        <ToggleableChild />
      </ErrorBoundary>,
    );

    expect(getByTestId('error-boundary-fallback')).toBeTruthy();
    expect(getByText('Something went wrong')).toBeTruthy();
    expect(getByText('Render explosion')).toBeTruthy();
    expect(onError).toHaveBeenCalledTimes(1);

    shouldThrow = false;
    await fireEvent.press(getByTestId('error-boundary-retry'));

    expect(getByTestId('healthy-child')).toBeTruthy();
  });

  it('renders RootNavigator when bootstrap succeeds without error', async () => {
    mockedUseAppBootstrap.mockReturnValue({
      isReady: true,
      bootstrapError: null,
      retry: jest.fn(),
    });

    const { getByTestId } = await render(<BootstrapShell />);
    expect(getByTestId('root-navigator')).toBeTruthy();
  });

  it('surfaces bootstrapError with a working retry button in BootstrapShell', async () => {
    const retry = jest.fn();
    mockedUseAppBootstrap.mockReturnValue({
      isReady: true,
      bootstrapError: 'Database initialization failed',
      retry,
    });

    const { getByTestId, getByText, queryByTestId } = await render(<BootstrapShell />);

    expect(queryByTestId('root-navigator')).toBeNull();
    expect(getByTestId('bootstrap-error-fallback')).toBeTruthy();
    expect(getByText('Unable to start Recall AI')).toBeTruthy();
    expect(getByText('Database initialization failed')).toBeTruthy();

    await fireEvent.press(getByTestId('bootstrap-error-retry'));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
