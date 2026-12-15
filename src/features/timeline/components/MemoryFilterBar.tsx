import React from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Search, X } from 'lucide-react-native';
import { Pressable } from 'react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Chip } from '@core/ui';
import type {
  TimelineCategoryFilter,
  TimelineDateRange,
} from '../hooks/useMemoryTimeline';

export interface MemoryFilterBarProps {
  readonly searchQuery: string;
  readonly onSearchQueryChange: (query: string) => void;
  readonly categoryFilter: TimelineCategoryFilter;
  readonly onCategoryChange: (category: TimelineCategoryFilter) => void;
  readonly dateRange: TimelineDateRange;
  readonly onDateRangeChange: (range: TimelineDateRange) => void;
  readonly testID?: string;
}

const CATEGORY_OPTIONS: ReadonlyArray<{
  readonly key: TimelineCategoryFilter;
  readonly label: string;
}> = [
  { key: 'all', label: 'All' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'reminders', label: 'Reminders' },
  { key: 'ideas', label: 'Ideas' },
  { key: 'events', label: 'Events' },
  { key: 'documents', label: 'Documents' },
  { key: 'notes', label: 'Notes' },
  { key: 'other', label: 'Other' },
];

const DATE_RANGE_OPTIONS: ReadonlyArray<{
  readonly key: TimelineDateRange;
  readonly label: string;
}> = [
  { key: 'all', label: 'All Time' },
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 Days' },
  { key: '30d', label: '30 Days' },
];

export function MemoryFilterBar({
  searchQuery,
  onSearchQueryChange,
  categoryFilter,
  onCategoryChange,
  dateRange,
  onDateRangeChange,
  testID = 'memory-filter-bar',
}: MemoryFilterBarProps): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();

  return (
    <View testID={testID} style={{ gap: spacing.sm }}>
      <View
        style={[
          styles.searchContainer,
          {
            minHeight: touchTarget.min,
            borderRadius: radii.md,
            backgroundColor: colors.bg.surface,
            borderColor: colors.border.hairline,
            paddingHorizontal: spacing.md,
          },
        ]}
      >
        <Search size={18} color={colors.text.muted} />
        <TextInput
          testID="timeline-search-input"
          value={searchQuery}
          onChangeText={onSearchQueryChange}
          placeholder="Search memories (FTS5)..."
          placeholderTextColor={colors.text.muted}
          returnKeyType="search"
          accessibilityLabel="Search memories"
          style={[
            typography.body,
            styles.searchInput,
            { color: colors.text.primary, marginLeft: spacing.sm },
          ]}
        />
        {searchQuery.length > 0 ? (
          <Pressable
            testID="timeline-search-clear"
            onPress={() => onSearchQueryChange('')}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={8}
            style={styles.clearBtn}
          >
            <X size={16} color={colors.text.secondary} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.xs }}
        testID="timeline-category-filters"
      >
        {CATEGORY_OPTIONS.map((item) => (
          <Chip
            key={item.key}
            label={item.label}
            selected={categoryFilter === item.key}
            onPress={() => onCategoryChange(item.key)}
            testID={`timeline-filter-${item.key}`}
          />
        ))}
      </ScrollView>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.xs }}
        testID="timeline-date-filters"
      >
        {DATE_RANGE_OPTIONS.map((item) => (
          <Chip
            key={item.key}
            label={item.label}
            selected={dateRange === item.key}
            onPress={() => onDateRangeChange(item.key)}
            testID={`timeline-date-${item.key}`}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 8,
  },
  clearBtn: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
