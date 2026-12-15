import React from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Search } from 'lucide-react-native';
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
}

const CATEGORIES: readonly {
  readonly value: TimelineCategoryFilter;
  readonly label: string;
}[] = [
  { value: 'all', label: 'All' },
  { value: 'note', label: 'Notes' },
  { value: 'expense', label: 'Expenses' },
  { value: 'reminder', label: 'Reminders' },
  { value: 'event', label: 'Events' },
  { value: 'voice', label: 'Voice' },
  { value: 'document', label: 'Docs' },
];

const DATE_RANGES: readonly {
  readonly value: TimelineDateRange;
  readonly label: string;
}[] = [
  { value: 'all', label: 'All Time' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
];

export function MemoryFilterBar({
  searchQuery,
  onSearchQueryChange,
  categoryFilter,
  onCategoryChange,
  dateRange,
  onDateRangeChange,
}: MemoryFilterBarProps): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();

  return (
    <View testID="memory-filter-bar" style={{ gap: spacing.sm }}>
      <View
        style={[
          styles.searchBox,
          {
            minHeight: touchTarget.min,
            backgroundColor: colors.bg.surface,
            borderColor: colors.border.hairline,
            borderRadius: radii.md,
            paddingHorizontal: spacing.md,
          },
        ]}
      >
        <Search size={18} color={colors.text.muted} />
        <TextInput
          testID="timeline-search-input"
          value={searchQuery}
          onChangeText={onSearchQueryChange}
          placeholder="Search memories (FTS5)…"
          placeholderTextColor={colors.text.muted}
          accessibilityLabel="Search memories"
          style={[
            typography.body,
            styles.input,
            { color: colors.text.primary, marginLeft: spacing.sm },
          ]}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.xs }}
      >
        {CATEGORIES.map((item) => (
          <Chip
            key={item.value}
            label={item.label}
            selected={categoryFilter === item.value}
            onPress={() => onCategoryChange(item.value)}
            testID={`timeline-filter-cat-${item.value}`}
          />
        ))}
        {DATE_RANGES.map((item) => (
          <Chip
            key={item.value}
            label={item.label}
            selected={dateRange === item.value}
            onPress={() => onDateRangeChange(item.value)}
            testID={`timeline-filter-date-${item.value}`}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  input: {
    flex: 1,
    paddingVertical: 10,
  },
});
