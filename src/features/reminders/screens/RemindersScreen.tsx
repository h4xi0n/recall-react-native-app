import React, { useCallback, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list';
import { Bell, CheckCircle2, Circle, Sparkles } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { useResponsiveLayout } from '@core/hooks/useResponsiveLayout';
import { Button, Card, Chip, EmptyState, Skeleton } from '@core/ui';
import { formatDateTime } from '@core/utils/date';
import type { ReminderRow } from '@db/schema';
import type { MainTabScreenProps } from '@app/navigation/types';
import { EventTimelineList } from '../components/EventTimelineList';
import {
  useRemindersAndEvents,
  type ReminderStatusFilter,
  type TaskSuggestion,
} from '../hooks/useRemindersAndEvents';

const STATUS_FILTERS: readonly {
  readonly value: ReminderStatusFilter;
  readonly label: string;
}[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'completed', label: 'Completed' },
  { value: 'snoozed', label: 'Snoozed' },
  { value: 'all', label: 'All' },
];

interface ReminderItemCardProps {
  readonly reminder: ReminderRow;
  readonly onToggleComplete: (reminder: ReminderRow) => void;
  readonly onPress: (reminderId: string) => void;
}

const ReminderItemCard = React.memo(function ReminderItemCard({
  reminder,
  onToggleComplete,
  onPress,
}: ReminderItemCardProps): React.JSX.Element {
  const { colors, spacing, typography } = useTheme();
  const isCompleted = reminder.status === 'completed';

  const priorityColor =
    reminder.priority === 'high'
      ? colors.status.error
      : reminder.priority === 'low'
        ? colors.text.muted
        : colors.accent.violetSoft;

  return (
    <Card
      onPress={() => onPress(reminder.id)}
      testID={`reminder-card-${reminder.id}`}
      accessibilityLabel={`Reminder: ${reminder.title}, ${reminder.status}`}
      style={{ marginBottom: spacing.sm }}
    >
      <View style={styles.cardRow}>
        <Pressable
          testID={`reminder-toggle-${reminder.id}`}
          accessibilityRole="checkbox"
          accessibilityLabel={`Mark ${reminder.title} as ${isCompleted ? 'pending' : 'completed'}`}
          accessibilityState={{ checked: isCompleted }}
          onPress={() => onToggleComplete(reminder)}
          style={styles.toggleTarget}
          hitSlop={6}
        >
          {isCompleted ? (
            <CheckCircle2 size={22} color={colors.epistemic.verified} />
          ) : (
            <Circle size={22} color={colors.text.secondary} />
          )}
        </Pressable>

        <View style={styles.cardContent}>
          <Text
            allowFontScaling
            numberOfLines={2}
            style={[
              typography.title,
              {
                color: isCompleted ? colors.text.muted : colors.text.primary,
                textDecorationLine: isCompleted ? 'line-through' : 'none',
              },
            ]}
          >
            {reminder.title}
          </Text>

          {reminder.notes ? (
            <Text
              allowFontScaling
              numberOfLines={1}
              style={[
                typography.caption,
                { color: colors.text.secondary, marginTop: spacing.xs },
              ]}
            >
              {reminder.notes}
            </Text>
          ) : null}

          <View style={[styles.metaRow, { marginTop: spacing.xs }]}>
            <Text
              allowFontScaling
              style={[
                typography.micro,
                { color: priorityColor, marginRight: spacing.sm },
              ]}
            >
              {reminder.priority.toUpperCase()}
            </Text>

            {reminder.dueAt ? (
              <Text
                allowFontScaling
                style={[
                  typography.caption,
                  typography.tabularNums,
                  { color: colors.text.secondary, marginRight: spacing.sm },
                ]}
              >
                {formatDateTime(reminder.dueAt)}
              </Text>
            ) : null}

            {reminder.localNotificationId ? (
              <Bell size={13} color={colors.accent.violetSoft} />
            ) : null}
          </View>
        </View>
      </View>
    </Card>
  );
});

export function RemindersScreen({
  navigation,
}: MainTabScreenProps<'RemindersTab'>): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();
  const { insets, contentMaxWidth } = useResponsiveLayout();
  const {
    state,
    statusFilter,
    setStatusFilter,
    refresh,
    toggleComplete,
    acceptSuggestion,
  } = useRemindersAndEvents();

  const handleOpenDetail = useCallback(
    (reminderId: string) => {
      navigation.navigate('ReminderDetailModal', { reminderId });
    },
    [navigation],
  );

  const handleOpenMemory = useCallback(
    (memoryId: string) => {
      navigation.navigate('MemoryDetail', { memoryId });
    },
    [navigation],
  );

  const handleToggle = useCallback(
    (reminder: ReminderRow) => {
      void toggleComplete(reminder);
    },
    [toggleComplete],
  );

  const handleAcceptSuggestion = useCallback(
    (suggestion: TaskSuggestion) => {
      void acceptSuggestion(suggestion);
    },
    [acceptSuggestion],
  );

  const keyExtractor = useCallback((item: ReminderRow) => item.id, []);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<ReminderRow>) => (
      <ReminderItemCard
        reminder={item}
        onToggleComplete={handleToggle}
        onPress={handleOpenDetail}
      />
    ),
    [handleOpenDetail, handleToggle],
  );

  const listHeader = useMemo(() => {
    if (state.status !== 'success' || state.data.suggestions.length === 0) {
      return null;
    }

    return (
      <Card
        testID="reminders-suggestions-card"
        elevated
        style={{ marginBottom: spacing.md }}
      >
        <View style={[styles.sectionRow, { marginBottom: spacing.sm }]}>
          <Sparkles size={14} color={colors.accent.violetSoft} />
          <Text
            allowFontScaling
            style={[
              typography.micro,
              { color: colors.accent.violetSoft, marginLeft: spacing.xs },
            ]}
          >
            AI TASK SUGGESTIONS
          </Text>
        </View>

        {state.data.suggestions.map((suggestion) => (
          <View
            key={suggestion.id}
            style={[styles.suggestionRow, { marginTop: spacing.xs }]}
          >
            <View style={styles.suggestionText}>
              <Text
                allowFontScaling
                numberOfLines={1}
                style={[typography.body, { color: colors.text.primary }]}
              >
                {suggestion.title}
              </Text>
              <Text
                allowFontScaling
                style={[typography.caption, { color: colors.text.muted }]}
              >
                From {suggestion.sourceLabel}
              </Text>
            </View>
            <Button
              testID={`accept-suggestion-${suggestion.memoryId}`}
              label="Add"
              variant="secondary"
              onPress={() => handleAcceptSuggestion(suggestion)}
            />
          </View>
        ))}
      </Card>
    );
  }, [colors.accent.violetSoft, colors.text.muted, colors.text.primary, handleAcceptSuggestion, spacing.md, spacing.xs, state, typography]);

  const listFooter = useMemo(() => {
    if (state.status !== 'success') {
      return null;
    }
    return (
      <EventTimelineList
        events={state.data.upcomingEvents}
        onPressEvent={handleOpenMemory}
      />
    );
  }, [handleOpenMemory, state]);

  return (
    <View
      testID="reminders-screen"
      style={[
        styles.container,
        {
          backgroundColor: colors.bg.canvas,
          paddingTop: insets.top + spacing.lg,
          paddingHorizontal: spacing.lg,
        },
      ]}
    >
      <View
        style={[
          styles.inner,
          contentMaxWidth
            ? { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }
            : null,
        ]}
      >
        <View style={styles.headerRow}>
          <Text
            allowFontScaling
            accessibilityRole="header"
            style={[typography.display, { color: colors.text.primary }]}
          >
            Reminders
          </Text>
          <Button
            testID="reminders-add-note-button"
            label="+ Note"
            variant="secondary"
            onPress={() =>
              navigation.navigate('UniversalCaptureModal', { initialMode: 'note' })
            }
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
          {STATUS_FILTERS.map((item) => (
            <Chip
              key={item.value}
              label={item.label}
              selected={statusFilter === item.value}
              onPress={() => setStatusFilter(item.value)}
              testID={`reminders-filter-${item.value}`}
            />
          ))}
        </ScrollView>

        {state.status === 'loading' ? (
          <View testID="reminders-loading" style={{ gap: spacing.md }}>
            <Skeleton height={84} borderRadius={radii.card} />
            <Skeleton height={84} borderRadius={radii.card} />
            <Skeleton height={84} borderRadius={radii.card} />
          </View>
        ) : null}

        {state.status === 'error' ? (
          <Card testID="reminders-error" style={{ borderColor: colors.status.error }}>
            <Text
              allowFontScaling
              style={[typography.title, { color: colors.status.error }]}
            >
              Could not load reminders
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
              testID="reminders-retry-button"
              label="Retry"
              variant="secondary"
              onPress={() => void refresh()}
              style={{ marginTop: spacing.md }}
            />
          </Card>
        ) : null}

        {state.status === 'empty' ? (
          <View style={styles.body}>
            <EmptyState
              title="All caught up"
              description="Tasks and calendar events extracted from your notes appear here."
              actionLabel="Add Note"
              onAction={() =>
                navigation.navigate('UniversalCaptureModal', { initialMode: 'note' })
              }
              testID="reminders-empty"
            />
          </View>
        ) : null}

        {state.status === 'success' ? (
          <View style={styles.listWrap}>
            <FlashList
              testID="reminders-flashlist"
              data={state.data.reminders as ReminderRow[]}
              keyExtractor={keyExtractor}
              renderItem={renderItem}
              ListHeaderComponent={listHeader}
              ListFooterComponent={listFooter}
              ListEmptyComponent={
                <Card style={{ marginBottom: spacing.md }}>
                  <Text
                    allowFontScaling
                    style={[typography.body, { color: colors.text.secondary }]}
                  >
                    No {statusFilter === 'all' ? '' : `${statusFilter} `}reminders.
                  </Text>
                </Card>
              }
              contentContainerStyle={{ paddingBottom: insets.bottom + spacing['2xl'] }}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  inner: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  body: {
    flex: 1,
    justifyContent: 'center',
  },
  listWrap: {
    flex: 1,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  toggleTarget: {
    minWidth: 48,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: -10,
    marginTop: -6,
  },
  cardContent: {
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  suggestionText: {
    flex: 1,
  },
});
