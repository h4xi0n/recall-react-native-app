import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useMotionConfig } from '@core/theme/motion';
import { useTheme } from '@core/theme/ThemeContext';
import type { AgentStepType } from '@db/repositories/chatRepository';

export interface AgentStepItem {
  readonly id: string;
  readonly stepType: AgentStepType;
  readonly label: string;
}

export interface AgentStepTelemetryProps {
  readonly steps: readonly AgentStepItem[];
  readonly isStreaming: boolean;
  readonly testID?: string;
}

const STEP_TYPE_TAG: Record<AgentStepType, string> = {
  retrieval: 'RETRIEVE',
  tool: 'TOOL',
  synthesis: 'SYNTHESIS',
};

export function AgentStepTelemetry({
  steps,
  isStreaming,
  testID,
}: AgentStepTelemetryProps): React.JSX.Element | null {
  const { colors, radii, spacing, typography } = useTheme();
  const { reducedMotion, pulseDuration } = useMotionConfig();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!isStreaming || reducedMotion || pulseDuration === 0) {
      opacity.value = 1;
      return;
    }

    opacity.value = withRepeat(
      withTiming(0.45, {
        duration: pulseDuration,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true,
    );
  }, [isStreaming, opacity, pulseDuration, reducedMotion]);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  if (steps.length === 0 && !isStreaming) {
    return null;
  }

  const latestStep = steps[steps.length - 1];
  const labelText = latestStep
    ? `${STEP_TYPE_TAG[latestStep.stepType]} · ${latestStep.label}`
    : 'CONNECTING · Preparing stream…';

  return (
    <Animated.View
      testID={testID}
      accessibilityRole="text"
      accessibilityLabel={`Agent progress: ${labelText}`}
      style={[
        styles.pill,
        {
          backgroundColor: colors.bg.subtle,
          borderColor: colors.accent.violet,
          borderRadius: radii.pill,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.xs + 2,
          marginBottom: spacing.sm,
        },
        pulseStyle,
      ]}
    >
      <View
        style={[
          styles.dot,
          {
            backgroundColor: isStreaming
              ? colors.accent.violet
              : colors.epistemic.verified,
          },
        ]}
      />
      <Text
        allowFontScaling
        numberOfLines={1}
        style={[typography.caption, { color: colors.accent.violetSoft, flexShrink: 1 }]}
      >
        {labelText}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderWidth: 1,
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
