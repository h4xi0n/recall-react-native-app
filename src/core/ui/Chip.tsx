import React from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@core/theme/ThemeContext';

export interface ChipProps {
  readonly label: string;
  readonly selected?: boolean;
  readonly onPress?: () => void;
  readonly style?: StyleProp<ViewStyle>;
  readonly accessibilityLabel?: string;
  readonly testID?: string;
}

export function Chip({
  label,
  selected = false,
  onPress,
  style,
  accessibilityLabel,
  testID,
}: ChipProps): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      hitSlop={6}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={onPress ? { selected } : undefined}
      style={[
        styles.base,
        {
          borderRadius: radii.pill,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.xs + 2,
          backgroundColor: selected ? colors.accent.violetTint : colors.bg.subtle,
          borderColor: selected ? colors.accent.violet : colors.border.hairline,
        },
        style,
      ]}
    >
      <Text
        allowFontScaling
        style={[
          typography.caption,
          { color: selected ? colors.accent.violetSoft : colors.text.secondary },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
