import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Card } from '@core/ui';
import { formatMinorCurrency } from '@core/utils/currency';
import type { MonthlyCurrencySpend } from '@db/repositories/extractionRepository';
import type { CategorySpendItem } from '../hooks/useExpenses';

export interface MonthlySpendChartProps {
  readonly monthlyTotals: readonly MonthlyCurrencySpend[];
  readonly categoryBreakdown: readonly CategorySpendItem[];
  readonly year: number;
  readonly month: number;
}

export function MonthlySpendChart({
  monthlyTotals,
  categoryBreakdown,
  year,
  month,
}: MonthlySpendChartProps): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();
  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  return (
    <Card testID="monthly-spend-chart" style={{ marginBottom: spacing.md }}>
      <Text allowFontScaling style={[typography.micro, { color: colors.text.muted }]}>
        MONTHLY SPEND · {monthLabel.toUpperCase()}
      </Text>

      <View style={[styles.totalsRow, { marginTop: spacing.sm, gap: spacing.md }]}>
        {monthlyTotals.length === 0 ? (
          <Text
            allowFontScaling
            style={[
              typography.display,
              typography.tabularNums,
              { color: colors.text.primary },
            ]}
          >
            {formatMinorCurrency(0, 'USD')}
          </Text>
        ) : (
          monthlyTotals.map((item) => (
            <View key={item.currency}>
              <Text
                allowFontScaling
                style={[
                  typography.display,
                  typography.tabularNums,
                  { color: colors.epistemic.verified },
                ]}
              >
                {formatMinorCurrency(item.totalMinor, item.currency)}
              </Text>
              <Text
                allowFontScaling
                style={[typography.caption, { color: colors.text.muted }]}
              >
                {item.count} receipt{item.count === 1 ? '' : 's'}
              </Text>
            </View>
          ))
        )}
      </View>

      {categoryBreakdown.length > 0 ? (
        <View style={{ marginTop: spacing.md, gap: spacing.xs }}>
          {categoryBreakdown.slice(0, 4).map((cat) => (
            <View key={cat.category} style={{ gap: 4 }}>
              <View style={styles.catLabelRow}>
                <Text
                  allowFontScaling
                  style={[typography.caption, { color: colors.text.secondary }]}
                >
                  {cat.category}
                </Text>
                <Text
                  allowFontScaling
                  style={[
                    typography.caption,
                    typography.tabularNums,
                    { color: colors.text.primary },
                  ]}
                >
                  {formatMinorCurrency(cat.totalMinor, cat.currency)} ({cat.percentage}%)
                </Text>
              </View>
              <View
                style={[
                  styles.barTrack,
                  {
                    backgroundColor: colors.bg.subtle,
                    borderRadius: radii.pill,
                  },
                ]}
              >
                <View
                  style={[
                    styles.barFill,
                    {
                      width: `${Math.max(4, Math.min(100, cat.percentage))}%`,
                      backgroundColor: colors.accent.violet,
                      borderRadius: radii.pill,
                    },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  totalsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
  },
  catLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  barTrack: {
    height: 6,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
  },
});
