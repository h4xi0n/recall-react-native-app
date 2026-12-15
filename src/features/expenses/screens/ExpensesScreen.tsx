import React, { useCallback, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list';
import { Search } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { useResponsiveLayout } from '@core/hooks/useResponsiveLayout';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ResponsivePane,
  Skeleton,
} from '@core/ui';
import type { ExpenseRow } from '@db/schema';
import type { MainTabScreenProps } from '@app/navigation/types';
import { MonthlySpendChart } from '../components/MonthlySpendChart';
import { ReceiptCard } from '../components/ReceiptCard';
import {
  useExpenses,
  type ExpenseCategoryFilter,
} from '../hooks/useExpenses';
import { ExpenseDetailContent } from './ExpenseDetailModal';

const CATEGORY_FILTERS: readonly {
  readonly value: ExpenseCategoryFilter;
  readonly label: string;
}[] = [
  { value: 'all', label: 'All' },
  { value: 'food', label: 'Food' },
  { value: 'travel', label: 'Travel' },
  { value: 'software', label: 'Software' },
  { value: 'utilities', label: 'Utilities' },
  { value: 'shopping', label: 'Shopping' },
  { value: 'other', label: 'Other' },
];

export function ExpensesScreen({
  navigation,
}: MainTabScreenProps<'ExpensesTab'>): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();
  const { insets, isExpanded } = useResponsiveLayout();
  const {
    state,
    searchQuery,
    setSearchQuery,
    categoryFilter,
    setCategoryFilter,
    refresh,
  } = useExpenses();

  const [selectedExpenseId, setSelectedExpenseId] = useState<string | null>(null);

  const handleSelectExpense = useCallback(
    (expenseId: string) => {
      if (isExpanded) {
        setSelectedExpenseId(expenseId);
      } else {
        navigation.navigate('ExpenseDetailModal', { expenseId });
      }
    },
    [isExpanded, navigation],
  );

  const handleOpenCapture = useCallback(() => {
    navigation.navigate('UniversalCaptureModal', { initialMode: 'camera' });
  }, [navigation]);

  const handleClearFilters = useCallback(() => {
    setSearchQuery('');
    setCategoryFilter('all');
  }, [setCategoryFilter, setSearchQuery]);

  const keyExtractor = useCallback((item: ExpenseRow) => item.id, []);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<ExpenseRow>) => (
      <ReceiptCard
        expense={item}
        isSelected={isExpanded && selectedExpenseId === item.id}
        onPress={handleSelectExpense}
      />
    ),
    [handleSelectExpense, isExpanded, selectedExpenseId],
  );

  const hasActiveFilter =
    searchQuery.trim().length > 0 || categoryFilter !== 'all';

  const listHeader = useMemo(() => {
    if (state.status !== 'success') {
      return null;
    }
    return (
      <MonthlySpendChart
        monthlyTotals={state.data.monthlyTotals}
        categoryBreakdown={state.data.categoryBreakdown}
        year={state.data.year}
        month={state.data.month}
      />
    );
  }, [state]);

  const masterPane = (
    <View
      style={[
        styles.masterContainer,
        {
          paddingTop: insets.top + spacing.lg,
          paddingHorizontal: spacing.lg,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <Text
          allowFontScaling
          accessibilityRole="header"
          style={[typography.display, { color: colors.text.primary }]}
        >
          Expenses
        </Text>
        <Button
          testID="expenses-scan-button"
          label="+ Receipt"
          variant="secondary"
          onPress={handleOpenCapture}
        />
      </View>

      <View
        style={[
          styles.searchBar,
          {
            backgroundColor: colors.bg.surface,
            borderColor: colors.border.hairline,
            borderRadius: radii.md,
            paddingHorizontal: spacing.md,
            marginTop: spacing.md,
          },
        ]}
      >
        <Search size={18} color={colors.text.muted} />
        <TextInput
          testID="expenses-search-input"
          accessibilityLabel="Search expenses by merchant or category"
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search merchant or category…"
          placeholderTextColor={colors.text.muted}
          style={[
            styles.searchInput,
            typography.body,
            { color: colors.text.primary, marginLeft: spacing.sm },
          ]}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[
          styles.filterRow,
          { paddingVertical: spacing.md, gap: spacing.sm },
        ]}
      >
        {CATEGORY_FILTERS.map((item) => (
          <Chip
            key={item.value}
            label={item.label}
            selected={categoryFilter === item.value}
            onPress={() => setCategoryFilter(item.value)}
            testID={`expenses-filter-${item.value}`}
          />
        ))}
      </ScrollView>

      {state.status === 'loading' ? (
        <View testID="expenses-loading" style={{ gap: spacing.md }}>
          <Skeleton height={120} borderRadius={radii.card} />
          <Skeleton height={92} borderRadius={radii.card} />
          <Skeleton height={92} borderRadius={radii.card} />
        </View>
      ) : null}

      {state.status === 'error' ? (
        <Card testID="expenses-error" style={{ borderColor: colors.status.error }}>
          <Text
            allowFontScaling
            style={[typography.title, { color: colors.status.error }]}
          >
            Could not load expenses
          </Text>
          <Text
            allowFontScaling
            style={[
              typography.body,
              { color: colors.text.secondary, marginTop: spacing.xs },
            ]}
          >
            {state.error.message}
          </Text>
          <Button
            testID="expenses-retry-button"
            label="Retry"
            variant="secondary"
            onPress={() => void refresh()}
            style={{ marginTop: spacing.md }}
          />
        </Card>
      ) : null}

      {state.status === 'empty' ? (
        <View style={styles.centerBody}>
          <EmptyState
            title="No expenses recorded"
            description="Snap a receipt or log an expense to track monthly spend."
            actionLabel="Scan Receipt"
            onAction={handleOpenCapture}
            testID="expenses-empty"
          />
        </View>
      ) : null}

      {state.status === 'success' ? (
        state.data.expenses.length === 0 && hasActiveFilter ? (
          <View style={styles.centerBody}>
            <EmptyState
              title="No matching expenses"
              description="Try clearing your search or category filter."
              actionLabel="Clear Filters"
              onAction={handleClearFilters}
              testID="expenses-filter-empty"
            />
          </View>
        ) : (
          <View style={styles.listWrap}>
            <FlashList
              testID="expenses-flashlist"
              data={state.data.expenses as ExpenseRow[]}
              keyExtractor={keyExtractor}
              renderItem={renderItem}
              ListHeaderComponent={listHeader}
              contentContainerStyle={{ paddingBottom: insets.bottom + spacing['2xl'] }}
            />
          </View>
        )
      ) : null}
    </View>
  );

  const detailPane = isExpanded ? (
    <View
      style={[
        styles.detailPaneWrap,
        {
          paddingTop: insets.top + spacing.lg,
          paddingHorizontal: spacing.xl,
        },
      ]}
    >
      {selectedExpenseId ? (
        <ExpenseDetailContent
          expenseId={selectedExpenseId}
          onSaved={() => void refresh()}
          onDeleted={() => {
            setSelectedExpenseId(null);
            void refresh();
          }}
          onOpenMemory={(memoryId) =>
            navigation.navigate('MemoryDetail', { memoryId })
          }
        />
      ) : (
        <View style={styles.centerBody}>
          <EmptyState
            title="Select an expense"
            description="Choose a receipt from the list to inspect or verify its details."
            testID="expenses-detail-placeholder"
          />
        </View>
      )}
    </View>
  ) : undefined;

  return (
    <View
      testID="expenses-screen"
      style={[styles.screen, { backgroundColor: colors.bg.canvas }]}
    >
      <ResponsivePane master={masterPane} detail={detailPane} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  masterContainer: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    minHeight: 48,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  listWrap: {
    flex: 1,
  },
  centerBody: {
    flex: 1,
    justifyContent: 'center',
  },
  detailPaneWrap: {
    flex: 1,
  },
});
