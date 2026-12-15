import React, { useEffect } from 'react';
import { StyleSheet, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useMotionConfig } from '@core/theme/motion';
import { useTheme } from '@core/theme/ThemeContext';

export interface SkeletonProps {
  readonly width?: DimensionValue;
  readonly height?: number;
  readonly borderRadius?: number;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
}

export function Skeleton({
  width = '100%',
  height = 16,
  borderRadius,
  style,
  testID,
}: SkeletonProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { reducedMotion, pulseDuration } = useMotionConfig();
  const opacity = useSharedValue(0.65);

  useEffect(() => {
    if (reducedMotion) {
      opacity.value = 0.7;
      return;
    }

    opacity.value = withRepeat(
      withSequence(
        withTiming(1, { duration: pulseDuration }),
        withTiming(0.45, { duration: pulseDuration }),
      ),
      -1,
      true,
    );
  }, [opacity, pulseDuration, reducedMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.base,
        {
          width,
          height,
          borderRadius: borderRadius ?? radii.sm,
          backgroundColor: colors.bg.subtle,
        },
        animatedStyle,
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
  },
});
