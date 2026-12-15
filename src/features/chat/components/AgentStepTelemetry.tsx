import React, { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '@core/theme/ThemeContext';
import type { AgentStepPreview } from '@store/slices/chatSlice';

export interface AgentStepTelemetryProps {
  readonly steps: readonly AgentStepPreview[];
  readonly isStreaming: boolean;
  readonly testID?: string;
}

export function AgentStepTelemetry({
  steps,
  isStreaming,
  testID,
}: AgentStepTelemetryProps): React.JSX.Element | null {
  const { colors, radii, spacing, typography } = useTheme();
  const reducedMotion = useReducedMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (isStreaming && !reducedMotion) {
      pulse.value = withRepeat(withTiming(0.45, { duration: 750 }), -1, true);
    } else {
      pulse.value = 1;
    }
  }, [isStreaming, pulse, reducedMotion]);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  if (steps.length === 0 && !isStreaming) {
    return null;
  }

  return (
    <View testID={testID ?? 'agent-step-telemetry'} style={{ marginBottom: spacing.sm }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.row, { gap: spacing.xs }]}
      >
        {steps.map((step, index) => {
          const isLatest = isStreaming && index === steps.length - 1;
          return (
            <Animated.View
              key={step.id}
              style={[
                styles.pill,
                isLatest ? pulseStyle : undefined,
                {
                  backgroundColor: colors.bg.elevated,
                  borderColor: isLatest
                    ? colors.accent.violet
                    : colors.border.hairline,
                  borderRadius: radii.pill,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.xs,
                },
              ]}
            >
              <Text
                allowFontScaling
                style={[typography.micro, { color: colors.accent.violetSoft }]}
              >
                {step.stepType.toUpperCase()}
              </Text>
              <Text
                allowFontScaling
                numberOfLines={1}
                style={[
                  typography.caption,
                  { color: colors.text.secondary, marginLeft: spacing.xs },
                ]}
              >
                {step.label}
              </Text>
            </Animated.View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
});
