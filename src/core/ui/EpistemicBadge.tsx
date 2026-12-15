import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@core/theme/ThemeContext';

export type EpistemicTier =
  | 'verified'
  | 'evidence_backed'
  | 'inference'
  | 'unknown'
  | 'offline_match';

export interface EpistemicBadgeProps {
  readonly tier: EpistemicTier;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
}

const TIER_LABELS: Record<EpistemicTier, string> = {
  verified: 'Verified',
  evidence_backed: 'Evidence Backed',
  inference: 'Inference',
  unknown: 'Unknown',
  offline_match: 'Offline Local Match',
};

export function EpistemicBadge({
  tier,
  style,
  testID,
}: EpistemicBadgeProps): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();

  const tierColor = (() => {
    switch (tier) {
      case 'verified':
        return colors.epistemic.verified;
      case 'evidence_backed':
        return colors.epistemic.evidence;
      case 'inference':
        return colors.epistemic.inference;
      case 'unknown':
      case 'offline_match':
        return colors.epistemic.unknown;
    }
  })();

  const label = TIER_LABELS[tier];

  return (
    <View
      testID={testID}
      accessibilityRole="text"
      accessibilityLabel={`Source confidence: ${label}`}
      style={[
        styles.badge,
        {
          borderRadius: radii.pill,
          paddingHorizontal: spacing.sm,
          paddingVertical: spacing.xs,
          borderColor: tierColor,
          backgroundColor: colors.bg.subtle,
        },
        style,
      ]}
    >
      <View style={[styles.dot, { backgroundColor: tierColor }]} />
      <Text allowFontScaling style={[typography.micro, { color: tierColor }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderWidth: 1,
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
