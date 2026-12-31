import React from 'react';
import { StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider } from 'expo-sqlite';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider as ReduxProvider } from 'react-redux';
import { ThemeProvider } from '@core/theme/ThemeContext';
import { migrateDbIfNeeded } from '@db/client';
import { store } from '@store/index';
import { useAppBootstrap } from './bootstrap/useAppBootstrap';
import { ErrorBoundary, ErrorFallbackView } from './ErrorBoundary';
import { RootNavigator } from './navigation/RootNavigator';

export function BootstrapShell(): React.JSX.Element {
  const { bootstrapError, retry } = useAppBootstrap();

  if (bootstrapError) {
    return (
      <ErrorFallbackView
        title="Unable to start Recall AI"
        message={bootstrapError}
        retryLabel="Retry"
        onRetry={retry}
        testID="bootstrap-error-fallback"
        retryTestID="bootstrap-error-retry"
      />
    );
  }

  return <RootNavigator />;
}

export function App(): React.JSX.Element {
  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={styles.root}>
        <SafeAreaProvider>
          <ReduxProvider store={store}>
            <SQLiteProvider databaseName="recall.db" onInit={migrateDbIfNeeded}>
              <ThemeProvider>
                <StatusBar style="light" />
                <BootstrapShell />
              </ThemeProvider>
            </SQLiteProvider>
          </ReduxProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}

export default App;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0D0E12',
  },
});
