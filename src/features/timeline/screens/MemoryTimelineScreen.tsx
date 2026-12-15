import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list';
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
import { formatRelativeTime } from '@core/utils/date';
import type { MemoryRow } from '@db/schema';
import type { MainTabScreenProps } from '@app/navigation/types';
import { MemoryFilterBar } from '../components/MemoryFilterBar';
import { useMemoryTimeline } from '../hooks/useMemoryTimeline';
import { MemoryDetailContent } from './MemoryDetailScreen';

interface TimelineItemCardProps {
  readonly item: MemoryRow;
  readonly isSelected: boolean;
  readonly onPress: (memoryId: string) => void;
}

const TimelineItemCard = React.memo(function TimelineItemCard({
  item,
  isSelected,
  onPress,
}: TimelineItemCardProps): React.JSX.Element {
  const { colors, spacing, typography } = useTheme();

  return (
    <Card
      elevated={isSelected}
      onPress={() => onPress(item.id)}
      testID={`timeline-item-${item.id}`}
      accessibilityLabel={`Memory: ${item.title}`}
      style={[
        { marginBottom: spacing.md },
        isSelected ? { borderColor: colors.accent.violet } : undefined,
      ]}
    >
      <View style={styles.itemMetaRow}>
        <View style={styles.itemChips}>
          <Chip label={item.category} selected={isSelected} />
          {item.isPinned === 1 ? <Chip label="Pinned" /> : null}
        </View>
        <Text
          allowFontScaling
          style={[
            typography.caption,
            typography.tabularNums,
            { color: colors.text.muted },
          ]}
        >
          {formatRelativeTime(item.createdAt)}
        </Text>
      </View>

      <Text
        allowFontScaling
        numberOfLines={1}
        style={[
          typography.title,
          { color: colors.text.primary, marginTop: spacing.sm },
        ]}
      >
        {item.title}
      </Text>

      <Text
        allowFontScaling
        numberOfLines={2}
        style={[
          typography.body,
          { color: colors.text.secondary, marginTop: spacing.xs },
        ]}
      >
        {item.summary}
      </Text>
    </Card>
  );
});

export function MemoryTimelineScreen({
  navigation,
  route,
}: MainTabScreenProps<'TimelineTab'>): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();
  const { insets, isExpanded } = useResponsiveLayout();
  const initialQuery = route.params?.initialQuery;

  const {
    state,
    searchQuery,
    setSearchQuery,
    categoryFilter,
    setCategoryFilter,
    dateRange,
    setDateRange,
    refresh,
  } = useMemoryTimeline({ initialQuery });

  const [selectedMemoryId, setSelectedMemoryId] = useState<string | null>(null);

  const handleSelectMemory = useCallback(
    (memoryId: string) => {
      if (isExpanded) {
        setSelectedMemoryId(memoryId);
      } else {
        navigation.navigate('MemoryDetail', { memoryId });
      }
    },
    [isExpanded, navigation],
  );

  const keyExtractor = useCallback((item: MemoryRow) => item.id, []);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<MemoryRow>) => (
      <TimelineItemCard
        item={item}
        isSelected={isExpanded && selectedMemoryId === item.id}
        onPress={handleSelectMemory}
      />
    ),
    [handleSelectMemory, isExpanded, selectedMemoryId],
  );

  const hasActiveFilter =
    searchQuery.trim().length > 0 ||
    categoryFilter !== 'all' ||
    dateRange !== 'all';

  const handleClearFilters = useCallback(() => {
    setSearchQuery('');
    setCategoryFilter('all');
    setDateRange('all');
  }, [setCategoryFilter, setDateRange, setSearchQuery]);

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
          Timeline
        </Text>
        <Button
          label="Capture"
          variant="secondary"
          onPress={() =>
            navigation.navigate('UniversalCaptureModal', { initialMode: 'note' })
          }
          testID="timeline-capture-btn"
        />
      </View>

      <View style={{ marginTop: spacing.md, marginBottom: spacing.md }}>
        <MemoryFilterBar
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          categoryFilter={categoryFilter}
          onCategoryChange={setCategoryFilter}
          dateRange={dateRange}
          onDateRangeChange={setDateRange}
        />
      </View>

      {state.status === 'loading' || state.status === 'idle' ? (
        <View testID="timeline-loading" style={{ gap: spacing.md }}>
          <Skeleton height={108} borderRadius={radii.card} />
          <Skeleton height={108} borderRadius={radii.card} />
          <Skeleton height={108} borderRadius={radii.card} />
        </View>
      ) : null}

      {state.status === 'error' ? (
        <Card testID="timeline-error" style={{ borderColor: colors.status.error }}>
          <Text allowFontScaling style={[typography.title, { color: colors.status.error }]}>
            Unable to load timeline
          </Text>
          <Text
            allowFontScaling
            style={[typography.body, { color: colors.text.secondary, marginTop: spacing.xs }]}
          >
            {state.error.message}
          </Text>
          <Button
            testID="timeline-retry-button"
            label="Retry"
            variant="secondary"
            onPress={() => {
              void refresh();
            }}
            style={{ marginTop: spacing.md }}
          />
        </Card>
      ) : null}

      {state.status === 'empty' ? (
        <View style={styles.centerBody}>
          <EmptyState
            testID="timeline-empty"
            title={hasActiveFilter ? 'No matching memories' : 'No memories yet'}
            description={
              hasActiveFilter
                ? 'Try clearing your search or category filters.'
                : 'Your captured notes, voice memos, and receipts will appear here.'
            }
            actionLabel={hasActiveFilter ? 'Clear Filters' : 'Capture Memory'}
            onAction={
              hasActiveFilter
                ? handleClearFilters
                : () =>
                    navigation.navigate('UniversalCaptureModal', {
                      initialMode: 'note',
                    })
            }
          />
        </View>
      ) : null}

      {state.status === 'success' ? (
        <View testID="timeline-success" style={styles.listWrap}>
          <FlashList
            testID="timeline-flash-list"
            data={state.data}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            contentContainerStyle={{ paddingBottom: insets.bottom + spacing['2xl'] }}
          />
        </View>
      ) : null}
    </View>
  );

  const detailPane = useMemo(() => {
    if (!isExpanded) return undefined;
    const activeId =
      selectedMemoryId ??
      (state.status === 'success' && state.data[0] ? state.data[0].id : null);

    return (
      <ScrollView
        testID="timeline-detail-pane"
        style={{ flex: 1, backgroundColor: colors.bg.canvas }}
        contentContainerStyle={{
          paddingTop: insets.top + spacing.lg,
          paddingBottom: insets.bottom + spacing['2xl'],
          paddingHorizontal: spacing.lg,
        }}
      >
        {activeId ? (
          <MemoryDetailContent
            memoryId={activeId}
            onSelectMemory={(nextId) => setSelectedMemoryId(nextId)}
            onOpenExpense={(expenseId) =>
              navigation.navigate('ExpenseDetailModal', { expenseId })
            }
            onOpenReminder={(reminderId) =>
              navigation.navigate('ReminderDetailModal', { reminderId })
            }
            onDeleted={() => {
              setSelectedMemoryId(null);
              void refresh();
            }}
          />
        ) : (
          <EmptyState
            testID="timeline-detail-placeholder"
            title="Select a memory"
            description="Choose a memory from the timeline to inspect details and related links."
          />
        )}
      </ScrollView>
    );
  }, [
    colors.bg.canvas,
    insets.bottom,
    insets.top,
    isExpanded,
    navigation,
    refresh,
    selectedMemoryId,
    spacing,
    state,
  ]);

  return (
    <View testID="timeline-screen" style={[styles.container, { backgroundColor: colors.bg.canvas }]}>
      <ResponsivePane master={masterPane} detail={detailPane} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  masterContainer: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  centerBody: {
    flex: 1,
    justifyContent: 'center',
  },
  listWrap: {
    flex: 1,
  },
  itemMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  itemChips: {
    flexDirection: 'row',
    gap: 6,
  },
});
