import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AlertCircle, CheckCircle2 } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Card, Chip } from '@core/ui';
import { formatMinorCurrency } from '@core/utils/currency';
import { formatShortDate } from '@core/utils/date';
import type { ExpenseRow } from '@db/schema';

export interface ReceiptCardProps {
  readonly expense: ExpenseRow;
  readonly isSelected?: boolean;
  readonly onPress: (expenseId: string) => void;
  readonly testID?: string;
}

export const ReceiptCard = React.memo(function ReceiptCard({
  expense,
  isSelected = false,
  onPress,
  testID,
}: ReceiptCardProps): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();
  const isVerified = expense.isVerified === 1;
  const needsReview = !isVerified && expense.confidence < 0.75;

  const badgeColor = isVerified
    ? colors.epistemic.verified
    : needsReview
      ? colors.epistemic.inference
      : colors.text.muted;
  const badgeLabel = isVerified
    ? 'Verified'
    : needsReview
      ? 'Needs Review'
      : 'Unverified';

  return (
    <Card
      elevated={isSelected}
      onPress={() => onPress(expense.id)}
      testID={testID ?? `receipt-card-${expense.id}`}
      accessibilityLabel={`${expense.merchant}, ${formatMinorCurrency(expense.amountMinor, expense.currency)}, ${badgeLabel}`}
      style={[
        { marginBottom: spacing.md },
        isSelected ? { borderColor: colors.accent.violet } : undefined,
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.merchantCol}>
          <Text
            allowFontScaling
            numberOfLines={1}
            style={[typography.title, { color: colors.text.primary }]}
          >
            {expense.merchant}
          </Text>
          <Text
            allowFontScaling
            style={[
              typography.caption,
              typography.tabularNums,
              { color: colors.text.secondary, marginTop: spacing.xs },
            ]}
          >
            {formatShortDate(expense.transactionAt)}
            {expense.paymentMethod ? ` · ${expense.paymentMethod}` : ''}
          </Text>
        </View>

        <View style={styles.amountCol}>
          <Text
            allowFontScaling
            style={[
              typography.title,
              typography.tabularNums,
              { color: colors.text.primary },
            ]}
          >
            {formatMinorCurrency(expense.amountMinor, expense.currency)}
          </Text>
          {expense.taxMinor !== null && expense.taxMinor > 0 ? (
            <Text
              allowFontScaling
              style={[
                typography.caption,
                typography.tabularNums,
                { color: colors.text.muted },
              ]}
            >
              Tax {formatMinorCurrency(expense.taxMinor, expense.currency)}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={[styles.bottomRow, { marginTop: spacing.md }]}>
        <Chip label={expense.category} />

        <View
          style={[
            styles.badge,
            {
              borderRadius: radii.pill,
              borderColor: badgeColor,
              paddingHorizontal: spacing.sm,
              paddingVertical: spacing.xs,
            },
          ]}
        >
          {isVerified ? (
            <CheckCircle2 size={12} color={badgeColor} />
          ) : (
            <AlertCircle size={12} color={badgeColor} />
          )}
          <Text
            allowFontScaling
            style={[
              typography.micro,
              { color: badgeColor, marginLeft: spacing.xs },
            ]}
          >
            {badgeLabel}
          </Text>
        </View>
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  merchantCol: {
    flex: 1,
  },
  amountCol: {
    alignItems: 'flex-end',
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
});
