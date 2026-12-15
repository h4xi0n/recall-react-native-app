import React, { useCallback } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { PRESS_SCALE, useMotionConfig } from '@core/theme/motion';
import { useTheme } from '@core/theme/ThemeContext';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: ButtonVariant;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly style?: StyleProp<ViewStyle>;
  readonly accessibilityLabel?: string;
  readonly accessibilityHint?: string;
  readonly testID?: string;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  style,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: ButtonProps): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();
  const { reducedMotion, springPreset } = useMotionConfig();
  const scale = useSharedValue(1);
  const isDisabled = disabled || loading;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = useCallback(() => {
    if (isDisabled) return;
    scale.value = reducedMotion ? PRESS_SCALE : withSpring(PRESS_SCALE, springPreset);
  }, [isDisabled, reducedMotion, scale, springPreset]);

  const handlePressOut = useCallback(() => {
    scale.value = reducedMotion ? 1 : withSpring(1, springPreset);
  }, [reducedMotion, scale, springPreset]);

  const variantContainerStyle: ViewStyle = (() => {
    switch (variant) {
      case 'primary':
        return { backgroundColor: colors.accent.violet, borderColor: colors.accent.violet };
      case 'secondary':
        return { backgroundColor: colors.bg.elevated, borderColor: colors.border.hairline };
      case 'ghost':
        return { backgroundColor: 'transparent', borderColor: 'transparent' };
      case 'danger':
        return { backgroundColor: colors.status.error, borderColor: colors.status.error };
    }
  })();

  const textColor =
    variant === 'secondary' || variant === 'ghost' ? colors.text.primary : '#FFFFFF';

  return (
    <AnimatedPressable
      testID={testID}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={[
        styles.base,
        {
          minHeight: touchTarget.min,
          borderRadius: radii.md,
          paddingHorizontal: spacing.lg,
          opacity: isDisabled ? 0.55 : 1,
        },
        variantContainerStyle,
        animatedStyle,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <Text
          allowFontScaling
          style={[typography.body, styles.label, { color: textColor }]}
          numberOfLines={1}
        >
          {label}
        </Text>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  label: {
    fontWeight: '600',
  },
});
