import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Button } from './Button';

export interface EmptyStateProps {
  readonly title: string;
  readonly description: string;
  readonly icon?: React.ReactNode;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
}

export function EmptyState({
  title,
  description,
  icon,
  actionLabel,
  onAction,
  style,
  testID,
}: EmptyStateProps): React.JSX.Element {
  const { colors, spacing, typography } = useTheme();

  return (
    <View testID={testID} style={[styles.container, { padding: spacing.xl }, style]}>
      {icon ? <View style={{ marginBottom: spacing.md }}>{icon}</View> : null}
      <Text
        allowFontScaling
        accessibilityRole="header"
        style={[typography.title, styles.centeredText, { color: colors.text.primary }]}
      >
        {title}
      </Text>
      <Text
        allowFontScaling
        style={[
          typography.body,
          styles.centeredText,
          { color: colors.text.secondary, marginTop: spacing.xs },
        ]}
      >
        {description}
      </Text>
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          onPress={onAction}
          variant="primary"
          style={{ marginTop: spacing.lg }}
          testID={testID ? `${testID}-action` : undefined}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  centeredText: {
    textAlign: 'center',
  },
});
