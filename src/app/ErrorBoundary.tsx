import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing, touchTarget } from '@core/theme/tokens';

export interface ErrorFallbackViewProps {
  readonly title: string;
  readonly message: string;
  readonly retryLabel?: string;
  readonly onRetry?: () => void;
  readonly testID?: string;
  readonly retryTestID?: string;
}

export function ErrorFallbackView({
  title,
  message,
  retryLabel = 'Try again',
  onRetry,
  testID = 'app-error-fallback',
  retryTestID = 'app-error-retry',
}: ErrorFallbackViewProps): React.JSX.Element {
  return (
    <View style={styles.container} testID={testID}>
      <View style={styles.card}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <Text style={styles.message}>{message}</Text>
        {onRetry ? (
          <Pressable
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel={retryLabel}
            testID={retryTestID}
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
          >
            <Text style={styles.buttonText}>{retryLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export interface ErrorBoundaryProps {
  readonly children: React.ReactNode;
  readonly onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
  readonly errorMessage: string | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message?.trim() || 'An unexpected error occurred.',
    };
  }

  public override componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    this.props.onError?.(error, errorInfo);
  }

  private readonly handleReset = (): void => {
    this.setState({
      hasError: false,
      errorMessage: null,
    });
  };

  public override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <ErrorFallbackView
          title="Something went wrong"
          message={this.state.errorMessage ?? 'An unexpected error occurred.'}
          retryLabel="Try again"
          onRetry={this.handleReset}
          testID="error-boundary-fallback"
          retryTestID="error-boundary-retry"
        />
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.canvas,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.bg.surface,
    borderWidth: 1,
    borderColor: colors.border.hairline,
    borderRadius: radii.modal,
    padding: spacing.xl,
    gap: spacing.md,
  },
  title: {
    color: colors.text.primary,
    fontSize: 20,
    fontWeight: '700',
  },
  message: {
    color: colors.text.secondary,
    fontSize: 15,
    lineHeight: 22,
  },
  button: {
    marginTop: spacing.sm,
    minHeight: touchTarget.min,
    borderRadius: radii.md,
    backgroundColor: colors.accent.violet,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  buttonPressed: {
    opacity: 0.85,
  },
  buttonText: {
    color: colors.text.primary,
    fontSize: 15,
    fontWeight: '600',
  },
});
