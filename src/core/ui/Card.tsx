import React, { useCallback } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { PRESS_SCALE, useMotionConfig } from '@core/theme/motion';
import { useTheme } from '@core/theme/ThemeContext';

export interface CardProps {
  readonly children: React.ReactNode;
  readonly elevated?: boolean;
  readonly onPress?: () => void;
  readonly style?: StyleProp<ViewStyle>;
  readonly accessibilityLabel?: string;
  readonly accessibilityHint?: string;
  readonly testID?: string;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Card({
  children,
  elevated = false,
  onPress,
  style,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: CardProps): React.JSX.Element {
  const { colors, radii, spacing } = useTheme();
  const { reducedMotion, springPreset } = useMotionConfig();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = useCallback(() => {
    if (!onPress) return;
    scale.value = reducedMotion ? PRESS_SCALE : withSpring(PRESS_SCALE, springPreset);
  }, [onPress, reducedMotion, scale, springPreset]);

  const handlePressOut = useCallback(() => {
    if (!onPress) return;
    scale.value = reducedMotion ? 1 : withSpring(1, springPreset);
  }, [onPress, reducedMotion, scale, springPreset]);

  const cardSurfaceStyle: ViewStyle = {
    backgroundColor: elevated ? colors.bg.elevated : colors.bg.surface,
    borderColor: colors.border.hairline,
    borderRadius: radii.card,
    padding: spacing.lg,
  };

  if (!onPress) {
    return (
      <View testID={testID} style={[styles.base, cardSurfaceStyle, style]}>
        {children}
      </View>
    );
  }

  return (
    <AnimatedPressable
      testID={testID}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={[styles.base, cardSurfaceStyle, animatedStyle, style]}
    >
      {children}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
  },
});
