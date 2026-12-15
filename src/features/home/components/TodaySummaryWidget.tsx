import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Card, EpistemicBadge } from '@core/ui';
import type { HomeDailySummary } from '../hooks/useHomeDashboard';

export interface TodaySummaryWidgetProps {
  readonly summary: HomeDailySummary;
  readonly isAurxConnected?: boolean;
  readonly testID?: string;
}

export function TodaySummaryWidget({
  summary,
  isAurxConnected = false,
  testID = 'today-summary-widget',
}: TodaySummaryWidgetProps): React.JSX.Element {
  const { colors, spacing, typography } = useTheme();

  return (
    <Card testID={testID}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Sparkles size={16} color={colors.accent.violetSoft} />
          <Text
            allowFontScaling
            accessibilityRole="header"
            style={[
              typography.micro,
              { color: colors.text.secondary, marginLeft: spacing.xs },
            ]}
          >
            TODAY&apos;S BRIEF
          </Text>
        </View>
        <EpistemicBadge tier={isAurxConnected ? 'verified' : 'offline_match'} />
      </View>

      <Text
        allowFontScaling
        style={[
          typography.title,
          typography.tabularNums,
          { color: colors.text.primary, marginTop: spacing.sm },
        ]}
      >
        {summary.headline}
      </Text>

      <Text
        allowFontScaling
        style={[typography.body, { color: colors.text.secondary, marginTop: spacing.xs }]}
      >
        {summary.narrative}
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
});
