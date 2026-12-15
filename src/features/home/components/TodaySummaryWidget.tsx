import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Card, EpistemicBadge } from '@core/ui';
import type { TodaySummaryData } from '../hooks/useHomeDashboard';

export interface TodaySummaryWidgetProps {
  readonly summary: TodaySummaryData;
  readonly isAurxConnected: boolean;
}

export function TodaySummaryWidget({
  summary,
  isAurxConnected,
}: TodaySummaryWidgetProps): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();

  return (
    <Card testID="today-summary-widget">
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Sparkles size={16} color={colors.accent.violetSoft} />
          <Text
            allowFontScaling
            accessibilityRole="header"
            style={[typography.title, { color: colors.text.primary, marginLeft: spacing.xs }]}
          >
            Today's Pulse
          </Text>
        </View>
        <EpistemicBadge
          tier={isAurxConnected ? 'verified' : 'offline_match'}
        />
      </View>

      <View style={[styles.metricsRow, { marginTop: spacing.md, gap: spacing.sm }]}>
        <View
          style={[
            styles.metricBox,
            {
              backgroundColor: colors.bg.elevated,
              borderColor: colors.border.hairline,
              borderRadius: radii.md,
              padding: spacing.sm,
            },
          ]}
        >
          <Text
            allowFontScaling
            style={[typography.title, typography.tabularNums, { color: colors.text.primary }]}
          >
            {summary.memoryCount}
          </Text>
          <Text allowFontScaling style={[typography.micro, { color: colors.text.muted }]}>
            MEMORIES
          </Text>
        </View>

        <View
          style={[
            styles.metricBox,
            {
              backgroundColor: colors.bg.elevated,
              borderColor: colors.border.hairline,
              borderRadius: radii.md,
              padding: spacing.sm,
            },
          ]}
        >
          <Text
            allowFontScaling
            style={[typography.title, typography.tabularNums, { color: colors.accent.blueSoft }]}
          >
            {summary.pendingReminderCount}
          </Text>
          <Text allowFontScaling style={[typography.micro, { color: colors.text.muted }]}>
            PENDING
          </Text>
        </View>

        <View
          style={[
            styles.metricBox,
            {
              backgroundColor: colors.bg.elevated,
              borderColor: colors.border.hairline,
              borderRadius: radii.md,
              padding: spacing.sm,
            },
          ]}
        >
          <Text
            allowFontScaling
            numberOfLines={1}
            style={[
              typography.title,
              typography.tabularNums,
              { color: colors.epistemic.verified },
            ]}
          >
            {summary.monthlySpendLabel}
          </Text>
          <Text allowFontScaling style={[typography.micro, { color: colors.text.muted }]}>
            MONTH SPEND
          </Text>
        </View>
      </View>

      <Text
        allowFontScaling
        numberOfLines={2}
        style={[typography.caption, { color: colors.text.secondary, marginTop: spacing.md }]}
      >
        {summary.highlightText}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metricsRow: {
    flexDirection: 'row',
  },
  metricBox: {
    flex: 1,
    borderWidth: 1,
  },
});
