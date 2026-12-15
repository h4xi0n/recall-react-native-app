import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Card } from '@core/ui';
import { formatMinorCurrency } from '@core/utils/currency';
import type {
  ExpenseCategory,
  MonthlyCurrencySpend,
} from '@db/repositories/extractionRepository';
import type { CategorySpendItem } from '../hooks/useExpenses';

export interface MonthlySpendChartProps {
  readonly monthlyTotals: readonly MonthlyCurrencySpend[];
  readonly categoryBreakdown: readonly CategorySpendItem[];
  readonly year: number;
  readonly month: number;
  readonly testID?: string;
}

const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  food: '#10B981',
  travel: '#3B82F6',
  software: '#8B5CF6',
  utilities: '#F59E0B',
  shopping: '#EC4899',
  other: '#64748B',
  uncategorized: '#6B7280',
};

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function formatMonthLabel(year: number, month: number): string {
  const name = MONTH_NAMES[month - 1] ?? `Month ${month}`;
  return `${name} ${year}`;
}

export const MonthlySpendChart = React.memo(function MonthlySpendChart({
  monthlyTotals,
  categoryBreakdown,
  year,
  month,
  testID = 'monthly-spend-chart',
}: MonthlySpendChartProps): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();

  return (
    <Card testID={testID} style={{ marginBottom: spacing.md }}>
      <View style={styles.headerRow}>
        <Text
          allowFontScaling
          style={[typography.micro, { color: colors.text.secondary }]}
        >
          {formatMonthLabel(year, month).toUpperCase()} SPEND
        </Text>
      </View>

      <View style={[styles.totalsRow, { marginTop: spacing.xs }]}>
        {monthlyTotals.length === 0 ? (
          <Text
            allowFontScaling
            style={[
              typography.display,
              typography.tabularNums,
              { color: colors.text.primary },
            ]}
          >
            $0.00
          </Text>
        ) : (
          monthlyTotals.map((total) => (
            <View
              key={total.currency}
              style={[styles.currencyBlock, { marginRight: spacing.lg }]}
            >
              <Text
                allowFontScaling
                testID={`monthly-total-${total.currency}`}
                style={[
                  typography.display,
                  typography.tabularNums,
                  { color: colors.text.primary },
                ]}
              >
                {formatMinorCurrency(total.totalMinor, total.currency)}
              </Text>
              <Text
                allowFontScaling
                style={[
                  typography.caption,
                  typography.tabularNums,
                  { color: colors.text.muted },
                ]}
              >
                {total.count} {total.count === 1 ? 'receipt' : 'receipts'}
                {total.taxTotalMinor > 0
                  ? ` · Tax ${formatMinorCurrency(total.taxTotalMinor, total.currency)}`
                  : ''}
              </Text>
            </View>
          ))
        )}
      </View>

      {categoryBreakdown.length > 0 ? (
        <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
          {categoryBreakdown.map((item) => {
            const barColor = CATEGORY_COLORS[item.category] ?? colors.accent.violet;
            const widthPct = Math.max(item.percentage, 4);
            return (
              <View key={item.category} testID={`category-bar-${item.category}`}>
                <View style={styles.categoryLabelRow}>
                  <View style={styles.categoryNameWrap}>
                    <View
                      style={[
                        styles.dot,
                        { backgroundColor: barColor, marginRight: spacing.xs },
                      ]}
                    />
                    <Text
                      allowFontScaling
                      style={[
                        typography.caption,
                        { color: colors.text.primary, textTransform: 'capitalize' },
                      ]}
                    >
                      {item.category}
                    </Text>
                  </View>
                  <Text
                    allowFontScaling
                    style={[
                      typography.caption,
                      typography.tabularNums,
                      { color: colors.text.secondary },
                    ]}
                  >
                    {formatMinorCurrency(item.totalMinor, item.currency)} ({item.percentage}%)
                  </Text>
                </View>
                <View
                  style={[
                    styles.track,
                    {
                      backgroundColor: colors.bg.subtle,
                      borderRadius: radii.pill,
                      marginTop: spacing.xs,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.fill,
                      {
                        width: `${widthPct}%`,
                        backgroundColor: barColor,
                        borderRadius: radii.pill,
                      },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </Card>
  );
});

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
  },
  currencyBlock: {
    marginBottom: 4,
  },
  categoryLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryNameWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  track: {
    height: 6,
    overflow: 'hidden',
    width: '100%',
  },
  fill: {
    height: '100%',
  },
});
