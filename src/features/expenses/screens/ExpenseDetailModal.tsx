import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';
import { useTheme } from '@core/theme/ThemeContext';
import { Button, Card, Chip, EmptyState } from '@core/ui';
import {
  formatMinorCurrency,
  getCurrencyFractionDigits,
  parseMajorToMinor,
} from '@core/utils/currency';
import { formatDateTime } from '@core/utils/date';
import {
  deleteExpense,
  getExpenseById,
  verifyExpense,
  type ExpenseCategory,
} from '@db/repositories/extractionRepository';
import type { ExpenseRow } from '@db/schema';
import type { RootStackScreenProps } from '@app/navigation/types';

const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'food',
  'travel',
  'software',
  'utilities',
  'shopping',
  'other',
  'uncategorized',
];

const COMMON_CURRENCIES = ['USD', 'INR', 'EUR', 'GBP', 'JPY'] as const;

function minorToMajorInput(amountMinor: number, currency: string): string {
  const digits = getCurrencyFractionDigits(currency);
  if (digits === 0) {
    return String(amountMinor);
  }
  return (amountMinor / 10 ** digits).toFixed(digits);
}

export interface ExpenseDetailContentProps {
  readonly expenseId: string;
  readonly onSaved?: (updated: ExpenseRow) => void;
  readonly onDeleted?: () => void;
  readonly onOpenMemory?: (memoryId: string) => void;
}

export function ExpenseDetailContent({
  expenseId,
  onSaved,
  onDeleted,
  onOpenMemory,
}: ExpenseDetailContentProps): React.JSX.Element {
  const sqlite = useSQLiteContext();
  const { colors, radii, spacing, typography } = useTheme();

  const [expense, setExpense] = useState<ExpenseRow | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [merchant, setMerchant] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [category, setCategory] = useState<ExpenseCategory>('uncategorized');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const row = getExpenseById(sqlite, expenseId);
    if (!row) {
      setExpense(null);
      setNotFound(true);
      return;
    }
    setNotFound(false);
    setExpense(row);
    setMerchant(row.merchant);
    setCurrency(row.currency);
    setAmountInput(minorToMajorInput(row.amountMinor, row.currency));
    setCategory((row.category as ExpenseCategory) ?? 'uncategorized');
    setErrorMsg(null);
  }, [expenseId, sqlite]);

  const handleVerifySave = useCallback(() => {
    if (!expense) return;
    const trimmedMerchant = merchant.trim();
    if (!trimmedMerchant) {
      setErrorMsg('Merchant name is required.');
      return;
    }
    const parsedMinor = parseMajorToMinor(amountInput, currency);
    if (parsedMinor === null || parsedMinor < 0) {
      setErrorMsg('Enter a valid non-negative amount.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const updated = verifyExpense(sqlite, expense.id, {
        merchant: trimmedMerchant,
        amountMinor: parsedMinor,
        currency: currency.trim().toUpperCase() || 'USD',
        category,
      });
      if (updated) {
        setExpense(updated);
        onSaved?.(updated);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setIsSaving(false);
    }
  }, [amountInput, category, currency, expense, merchant, onSaved, sqlite]);

  const handleDelete = useCallback(() => {
    if (!expense) return;
    const deleted = deleteExpense(sqlite, expense.id);
    if (deleted) {
      onDeleted?.();
    }
  }, [expense, onDeleted, sqlite]);

  if (notFound || !expense) {
    return (
      <View style={styles.emptyWrap}>
        <EmptyState
          title="Expense not found"
          description="This expense may have been deleted."
          testID="expense-detail-not-found"
        />
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: spacing['2xl'] }}
      keyboardShouldPersistTaps="handled"
    >
      <Card style={{ marginBottom: spacing.md }}>
        <Text
          allowFontScaling
          style={[typography.micro, { color: colors.text.secondary }]}
        >
          {expense.isVerified === 1 ? 'VERIFIED EXPENSE' : 'NEEDS VERIFICATION'}
        </Text>
        <Text
          allowFontScaling
          style={[
            typography.display,
            typography.tabularNums,
            { color: colors.text.primary, marginTop: spacing.xs },
          ]}
        >
          {formatMinorCurrency(expense.amountMinor, expense.currency)}
        </Text>
        <Text
          allowFontScaling
          style={[
            typography.caption,
            { color: colors.text.muted, marginTop: spacing.xs },
          ]}
        >
          {formatDateTime(expense.transactionAt)} · Confidence{' '}
          {Math.round(expense.confidence * 100)}%
        </Text>
      </Card>

      <Text
        allowFontScaling
        style={[
          typography.caption,
          { color: colors.text.secondary, marginBottom: spacing.xs },
        ]}
      >
        Merchant
      </Text>
      <TextInput
        testID="expense-merchant-input"
        accessibilityLabel="Merchant name"
        value={merchant}
        onChangeText={setMerchant}
        placeholder="Merchant name"
        placeholderTextColor={colors.text.muted}
        style={[
          styles.input,
          typography.body,
          {
            color: colors.text.primary,
            backgroundColor: colors.bg.elevated,
            borderColor: colors.border.hairline,
            borderRadius: radii.md,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            marginBottom: spacing.md,
          },
        ]}
      />

      <Text
        allowFontScaling
        style={[
          typography.caption,
          { color: colors.text.secondary, marginBottom: spacing.xs },
        ]}
      >
        Amount ({currency})
      </Text>
      <TextInput
        testID="expense-amount-input"
        accessibilityLabel="Expense amount"
        value={amountInput}
        onChangeText={setAmountInput}
        keyboardType="decimal-pad"
        placeholder="0.00"
        placeholderTextColor={colors.text.muted}
        style={[
          styles.input,
          typography.body,
          typography.tabularNums,
          {
            color: colors.text.primary,
            backgroundColor: colors.bg.elevated,
            borderColor: colors.border.hairline,
            borderRadius: radii.md,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            marginBottom: spacing.md,
          },
        ]}
      />

      <Text
        allowFontScaling
        style={[
          typography.caption,
          { color: colors.text.secondary, marginBottom: spacing.xs },
        ]}
      >
        Currency
      </Text>
      <View style={[styles.chipGroup, { marginBottom: spacing.md }]}>
        {COMMON_CURRENCIES.map((code) => (
          <Chip
            key={code}
            label={code}
            selected={currency === code}
            onPress={() => setCurrency(code)}
            testID={`expense-currency-${code}`}
          />
        ))}
      </View>

      <Text
        allowFontScaling
        style={[
          typography.caption,
          { color: colors.text.secondary, marginBottom: spacing.xs },
        ]}
      >
        Category
      </Text>
      <View style={[styles.chipGroup, { marginBottom: spacing.lg }]}>
        {EXPENSE_CATEGORIES.map((cat) => (
          <Chip
            key={cat}
            label={cat}
            selected={category === cat}
            onPress={() => setCategory(cat)}
            testID={`expense-category-${cat}`}
          />
        ))}
      </View>

      {errorMsg ? (
        <Text
          allowFontScaling
          testID="expense-detail-error"
          style={[
            typography.caption,
            { color: colors.status.error, marginBottom: spacing.md },
          ]}
        >
          {errorMsg}
        </Text>
      ) : null}

      <View style={{ gap: spacing.sm }}>
        <Button
          testID="expense-verify-save-button"
          label={expense.isVerified === 1 ? 'Save Changes' : 'Verify & Save'}
          onPress={handleVerifySave}
          loading={isSaving}
        />
        {onOpenMemory ? (
          <Button
            testID="expense-open-memory-button"
            label="View Source Memory"
            variant="secondary"
            onPress={() => onOpenMemory(expense.memoryId)}
          />
        ) : null}
        <Button
          testID="expense-delete-button"
          label="Delete Expense"
          variant="danger"
          onPress={handleDelete}
        />
      </View>
    </ScrollView>
  );
}

export function ExpenseDetailModal({
  navigation,
  route,
}: RootStackScreenProps<'ExpenseDetailModal'>): React.JSX.Element {
  const { colors, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();

  const handleDone = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleOpenMemory = useCallback(
    (memoryId: string) => {
      navigation.navigate('MemoryDetail', { memoryId });
    },
    [navigation],
  );

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      testID="expense-detail-modal"
      style={[
        styles.container,
        {
          backgroundColor: colors.bg.canvas,
          paddingTop: insets.top + spacing.lg,
          paddingHorizontal: spacing.lg,
        },
      ]}
    >
      <View style={[styles.modalHeader, { marginBottom: spacing.md }]}>
        <Text
          allowFontScaling
          accessibilityRole="header"
          style={[typography.title, { color: colors.text.primary }]}
        >
          Expense Detail
        </Text>
        <Button
          testID="expense-detail-close"
          label="Close"
          variant="ghost"
          onPress={handleDone}
        />
      </View>

      <ExpenseDetailContent
        expenseId={route.params.expenseId}
        onSaved={handleDone}
        onDeleted={handleDone}
        onOpenMemory={handleOpenMemory}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  input: {
    borderWidth: 1,
    minHeight: 48,
  },
  chipGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
