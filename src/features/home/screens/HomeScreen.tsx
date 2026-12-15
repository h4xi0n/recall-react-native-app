import React, { useCallback, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Bell, Bot, Search, Settings, Wifi, WifiOff } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { useResponsiveLayout } from '@core/hooks/useResponsiveLayout';
import { Button, Card, EmptyState, Skeleton } from '@core/ui';
import { formatDateTime } from '@core/utils/date';
import { createNavigationDebounce } from '@app/navigation/navigationGuard';
import type { MainTabScreenProps } from '@app/navigation/types';
import type { CaptureMode } from '@store/slices/captureSlice';
import { QuickCaptureBar } from '../components/QuickCaptureBar';
import { RecentMemoriesCard } from '../components/RecentMemoriesCard';
import { TodaySummaryWidget } from '../components/TodaySummaryWidget';
import { useHomeDashboard } from '../hooks/useHomeDashboard';

function getGreeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function HomeScreen({ navigation }: MainTabScreenProps<'HomeTab'>): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();
  const { insets, columns, contentMaxWidth } = useResponsiveLayout();
  const { state, syncSummary, refresh } = useHomeDashboard();
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const navDebounce = useRef(createNavigationDebounce(400)).current;

  const now = new Date();
  const dateLabel = now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const handleCapture = useCallback(
    (mode: CaptureMode) => {
      navDebounce.run(`UniversalCaptureModal:${mode}`, () => {
        navigation.navigate('UniversalCaptureModal', { initialMode: mode });
      });
    },
    [navDebounce, navigation],
  );

  const handleSearchSubmit = useCallback(() => {
    const trimmed = searchQuery.trim();
    navigation.navigate('TimelineTab', trimmed ? { initialQuery: trimmed } : undefined);
  }, [navigation, searchQuery]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);

  const syncPillLabel = !syncSummary.isOnline
    ? 'Offline'
    : syncSummary.mode === 'mock'
      ? 'Mock Mode'
      : syncSummary.connectionStatus === 'connected'
        ? 'aurx.ai Live'
        : 'aurx.ai';

  const syncPillText =
    syncSummary.pendingCount > 0
      ? `${syncPillLabel} · ${syncSummary.pendingCount} queued`
      : syncPillLabel;

  const isTwoCol = columns === 2;

  return (
    <ScrollView
      testID="home-screen"
      style={[styles.container, { backgroundColor: colors.bg.canvas }]}
      contentContainerStyle={[
        styles.contentContainer,
        {
          paddingTop: insets.top + spacing.lg,
          paddingBottom: insets.bottom + spacing['2xl'],
          paddingHorizontal: spacing.lg,
        },
      ]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            void handleRefresh();
          }}
          tintColor={colors.accent.violet}
        />
      }
      keyboardShouldPersistTaps="handled"
    >
      <View
        style={[
          styles.inner,
          contentMaxWidth ? { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' } : null,
        ]}
      >
        <View style={styles.headerRow}>
          <View style={styles.headerTextWrap}>
            <Text
              allowFontScaling
              style={[typography.caption, { color: colors.text.secondary }]}
            >
              {dateLabel}
            </Text>
            <Text
              allowFontScaling
              accessibilityRole="header"
              style={[typography.display, { color: colors.text.primary }]}
            >
              {getGreeting(now)}
            </Text>
          </View>

          <Pressable
            testID="home-settings-button"
            onPress={() => {
              navDebounce.run('SettingsAuth', () => {
                navigation.navigate('SettingsAuth');
              });
            }}
            accessibilityRole="button"
            accessibilityLabel={`Settings and sync status: ${syncPillText}`}
            style={[
              styles.syncPill,
              {
                minHeight: touchTarget.min,
                borderRadius: radii.pill,
                backgroundColor: colors.bg.surface,
                borderColor: colors.border.hairline,
                paddingHorizontal: spacing.md,
              },
            ]}
          >
            {syncSummary.isOnline ? (
              <Wifi size={14} color={colors.accent.blueSoft} />
            ) : (
              <WifiOff size={14} color={colors.epistemic.inference} />
            )}
            <Text
              allowFontScaling
              numberOfLines={1}
              style={[
                typography.caption,
                typography.tabularNums,
                { color: colors.text.primary, marginHorizontal: spacing.xs },
              ]}
            >
              {syncPillText}
            </Text>
            <Settings size={15} color={colors.text.secondary} />
          </Pressable>
        </View>

        <View style={[styles.searchRow, { marginTop: spacing.lg, gap: spacing.sm }]}>
          <View
            style={[
              styles.searchInputWrap,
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
              testID="home-search-input"
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={handleSearchSubmit}
              placeholder="Search memories offline..."
              placeholderTextColor={colors.text.muted}
              returnKeyType="search"
              accessibilityLabel="Search memories"
              style={[
                typography.body,
                styles.searchInput,
                { color: colors.text.primary, marginLeft: spacing.sm },
              ]}
            />
          </View>

          <Pressable
            testID="home-ai-assistant-btn"
            onPress={() => navigation.navigate('ChatTab')}
            accessibilityRole="button"
            accessibilityLabel="Open AI Assistant Chat"
            style={[
              styles.aiEntryBtn,
              {
                minHeight: touchTarget.min,
                minWidth: touchTarget.min,
                borderRadius: radii.md,
                backgroundColor: colors.accent.violetTint,
                borderColor: colors.accent.violet,
                paddingHorizontal: spacing.md,
              },
            ]}
          >
            <Bot size={20} color={colors.accent.violetSoft} />
            <Text
              allowFontScaling
              style={[
                typography.caption,
                { color: colors.accent.violetSoft, marginLeft: spacing.xs },
              ]}
            >
              Ask AI
            </Text>
          </Pressable>
        </View>

        <View style={{ marginTop: spacing.lg }}>
          <QuickCaptureBar onCapture={handleCapture} />
        </View>

        {state.status === 'loading' || state.status === 'idle' ? (
          <View testID="home-loading" style={{ marginTop: spacing.lg, gap: spacing.md }}>
            <Skeleton height={112} borderRadius={radii.card} />
            <Skeleton height={160} borderRadius={radii.card} />
          </View>
        ) : null}

        {state.status === 'error' ? (
          <Card testID="home-error" style={{ marginTop: spacing.lg, borderColor: colors.status.error }}>
            <Text
              allowFontScaling
              style={[typography.title, { color: colors.status.error }]}
            >
              Unable to load dashboard
            </Text>
            <Text
              allowFontScaling
              style={[typography.body, { color: colors.text.secondary, marginTop: spacing.xs }]}
            >
              {state.error.message}
            </Text>
            <Button
              testID="home-retry-button"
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
          <View style={{ marginTop: spacing.lg }}>
            <EmptyState
              testID="home-empty"
              title="No memories captured yet"
              description="Capture a note, receipt, voice memo, or document to build your local-first memory."
              actionLabel="Capture First Memory"
              onAction={() => handleCapture('note')}
            />
          </View>
        ) : null}

        {state.status === 'success' ? (
          <View
            testID="home-success"
            style={[
              isTwoCol ? styles.twoColGrid : styles.singleColStack,
              { marginTop: spacing.lg, gap: spacing.lg },
            ]}
          >
            <View style={isTwoCol ? styles.colHalf : undefined}>
              <TodaySummaryWidget
                summary={state.data.dailySummary}
                isAurxConnected={
                  syncSummary.mode === 'aurx' &&
                  syncSummary.connectionStatus === 'connected'
                }
              />

              <Card testID="home-upcoming-reminders-card" style={{ marginTop: spacing.lg }}>
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionTitleRow}>
                    <Bell size={16} color={colors.accent.blueSoft} />
                    <Text
                      allowFontScaling
                      accessibilityRole="header"
                      style={[
                        typography.title,
                        { color: colors.text.primary, marginLeft: spacing.xs },
                      ]}
                    >
                      Upcoming Reminders
                    </Text>
                  </View>
                  <Button
                    label="View All"
                    variant="ghost"
                    onPress={() => navigation.navigate('RemindersTab')}
                    testID="home-reminders-view-all"
                  />
                </View>

                {state.data.upcomingReminders.length === 0 ? (
                  <Text
                    allowFontScaling
                    style={[
                      typography.body,
                      { color: colors.text.secondary, marginTop: spacing.sm },
                    ]}
                  >
                    No pending reminders right now.
                  </Text>
                ) : (
                  <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
                    {state.data.upcomingReminders.map((reminder) => (
                      <Pressable
                        key={reminder.id}
                        testID={`home-reminder-item-${reminder.id}`}
                        onPress={() =>
                          navigation.navigate('ReminderDetailModal', {
                            reminderId: reminder.id,
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Open reminder ${reminder.title}`}
                        style={[
                          styles.reminderRow,
                          {
                            minHeight: touchTarget.min,
                            borderRadius: radii.md,
                            backgroundColor: colors.bg.elevated,
                            borderColor: colors.border.hairline,
                            padding: spacing.md,
                          },
                        ]}
                      >
                        <Text
                          allowFontScaling
                          numberOfLines={1}
                          style={[
                            typography.body,
                            styles.reminderTitle,
                            { color: colors.text.primary },
                          ]}
                        >
                          {reminder.title}
                        </Text>
                        <Text
                          allowFontScaling
                          style={[
                            typography.caption,
                            typography.tabularNums,
                            { color: colors.text.secondary, marginTop: 2 },
                          ]}
                        >
                          {reminder.dueAt
                            ? formatDateTime(reminder.dueAt)
                            : `Priority: ${reminder.priority}`}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </Card>
            </View>

            <View style={isTwoCol ? styles.colHalf : undefined}>
              <RecentMemoriesCard
                memories={state.data.recentMemories}
                onSelectMemory={(memoryId) =>
                  navigation.navigate('MemoryDetail', { memoryId })
                }
                onSeeAll={() => navigation.navigate('TimelineTab')}
              />
            </View>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    flexGrow: 1,
  },
  inner: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTextWrap: {
    flex: 1,
  },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 8,
  },
  aiEntryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  singleColStack: {
    flexDirection: 'column',
  },
  twoColGrid: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  colHalf: {
    flex: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  reminderRow: {
    borderWidth: 1,
  },
  reminderTitle: {
    fontWeight: '600',
  },
});
