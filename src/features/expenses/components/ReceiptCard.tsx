import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, AlertTriangle } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Card, Chip } from '@core/ui';
import { formatMinorCurrency } from '@core/utils/currency';
import { formatShortDate } from '@core/utils/date';
import type { ExpenseRow } from '@db/schema';

export interface ReceiptCardProps {
  readonly expense: ExpenseRow;
  readonly isSelected: boolean;
  readonly onPress: (expenseId: string) => void;
}

export const ReceiptCard = React.memo(function ReceiptCard({
  expense,
  isSelected,
  onPress,
}: ReceiptCardProps): React.JSX.Element {
  const { colors, spacing, typography } = useTheme();
  const isVerified = expense.isVerified === 1;
  const isLowConfidence = !isVerified && expense.confidence < 0.75;

  return (
    <Card
      elevated={isSelected}
      onPress={() => onPress(expense.id)}
      testID={`receipt-card-${expense.id}`}
      accessibilityLabel={`Expense ${expense.merchant} ${formatMinorCurrency(expense.amountMinor, expense.currency)}`}
      style={[
        { marginBottom: spacing.sm },
        isSelected ? { borderColor: colors.accent.violet } : undefined,
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.merchantWrap}>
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
              { color: colors.text.muted, marginTop: 2 },
            ]}
          >
            {formatShortDate(expense.transactionAt)}
            {expense.paymentMethod ? ` · ${expense.paymentMethod}` : ''}
          </Text>
        </View>

        <Text
          allowFontScaling
          style={[
            typography.title,
            typography.tabularNums,
            { color: colors.epistemic.verified },
          ]}
        >
          {formatMinorCurrency(expense.amountMinor, expense.currency)}
        </Text>
      </View>

      <View style={[styles.bottomRow, { marginTop: spacing.sm }]}>
        <Chip label={expense.category} />
        <View style={styles.statusRow}>
          {isVerified ? (
            <>
              <CheckCircle2 size={14} color={colors.epistemic.verified} />
              <Text
                allowFontScaling
                style={[
                  typography.caption,
                  { color: colors.epistemic.verified, marginLeft: 4 },
                ]}
              >
                Verified
              </Text>
            </>
          ) : isLowConfidence ? (
            <>
              <AlertTriangle size={14} color={colors.epistemic.inference} />
              <Text
                allowFontScaling
                style={[
                  typography.caption,
                  { color: colors.epistemic.inference, marginLeft: 4 },
                ]}
              >
                Needs Review
              </Text>
            </>
          ) : (
            <Text
              allowFontScaling
              style={[typography.caption, { color: colors.text.muted }]}
            >
              Auto-extracted
            </Text>
          )}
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
  merchantWrap: {
    flex: 1,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
