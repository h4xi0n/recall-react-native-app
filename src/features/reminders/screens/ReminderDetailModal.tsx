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
import { formatDateTime } from '@core/utils/date';
import {
  deleteReminder,
  getReminderById,
  updateReminder,
  type ReminderPriority,
} from '@db/repositories/extractionRepository';
import type { ReminderRow } from '@db/schema';
import type { RootStackScreenProps } from '@app/navigation/types';
import {
  cancelLocalReminderNotification,
  scheduleLocalReminderNotification,
} from '../hooks/useRemindersAndEvents';

const PRIORITIES: readonly ReminderPriority[] = ['low', 'normal', 'high'];

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function getTomorrowNineAmMs(nowMs: number = Date.now()): number {
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 9, 0, 0, 0).getTime();
}

export function ReminderDetailModal({
  navigation,
  route,
}: RootStackScreenProps<'ReminderDetailModal'>): React.JSX.Element {
  const sqlite = useSQLiteContext();
  const { colors, radii, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();

  const [reminder, setReminder] = useState<ReminderRow | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dueAt, setDueAt] = useState<number | null>(null);
  const [priority, setPriority] = useState<ReminderPriority>('normal');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    const row = getReminderById(sqlite, route.params.reminderId);
    if (!row) {
      setReminder(null);
      setNotFound(true);
      return;
    }
    setNotFound(false);
    setReminder(row);
    setTitle(row.title);
    setNotes(row.notes ?? '');
    setDueAt(row.dueAt);
    setPriority((row.priority as ReminderPriority) ?? 'normal');
    setFeedback(null);
    setErrorMsg(null);
  }, [route.params.reminderId, sqlite]);

  const handleSave = useCallback(() => {
    if (!reminder) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg('Title is required.');
      return;
    }

    setErrorMsg(null);
    const updated = updateReminder(sqlite, reminder.id, {
      title: trimmedTitle,
      notes: notes.trim() || null,
      dueAt,
      priority,
    });
    if (updated) {
      setReminder(updated);
      navigation.goBack();
    }
  }, [dueAt, navigation, notes, priority, reminder, sqlite, title]);

  const handleScheduleNotification = useCallback(async () => {
    if (!reminder) return;
    if (!dueAt || dueAt <= Date.now()) {
      setErrorMsg('Select a future due date first to schedule a notification.');
      return;
    }

    setIsBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      if (reminder.localNotificationId) {
        await cancelLocalReminderNotification(reminder.localNotificationId);
      }

      const outcome = await scheduleLocalReminderNotification(
        reminder.id,
        title.trim() || reminder.title,
        dueAt,
      );

      if (outcome.status === 'scheduled' && outcome.notificationId) {
        const updated = updateReminder(sqlite, reminder.id, {
          dueAt,
          localNotificationId: outcome.notificationId,
        });
        if (updated) {
          setReminder(updated);
        }
        setFeedback('Local notification scheduled.');
      } else if (outcome.status === 'denied') {
        setErrorMsg(
          'Notification permission denied. Enable notifications in device settings.',
        );
      } else {
        setErrorMsg('Due date must be in the future.');
      }
    } finally {
      setIsBusy(false);
    }
  }, [dueAt, reminder, sqlite, title]);

  const handleCancelNotification = useCallback(async () => {
    if (!reminder?.localNotificationId) return;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      await cancelLocalReminderNotification(reminder.localNotificationId);
      const updated = updateReminder(sqlite, reminder.id, {
        localNotificationId: null,
      });
      if (updated) {
        setReminder(updated);
      }
      setFeedback('Scheduled notification cancelled.');
    } finally {
      setIsBusy(false);
    }
  }, [reminder, sqlite]);

  const handleDelete = useCallback(async () => {
    if (!reminder) return;
    if (reminder.localNotificationId) {
      await cancelLocalReminderNotification(reminder.localNotificationId);
    }
    deleteReminder(sqlite, reminder.id);
    navigation.goBack();
  }, [navigation, reminder, sqlite]);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      testID="reminder-detail-modal"
      style={[
        styles.container,
        {
          backgroundColor: colors.bg.canvas,
          paddingTop: insets.top + spacing.lg,
          paddingHorizontal: spacing.lg,
        },
      ]}
    >
      <View style={[styles.headerRow, { marginBottom: spacing.md }]}>
        <Text
          allowFontScaling
          accessibilityRole="header"
          style={[typography.title, { color: colors.text.primary }]}
        >
          Reminder Detail
        </Text>
        <Button
          testID="reminder-detail-close"
          label="Close"
          variant="ghost"
          onPress={() => navigation.goBack()}
        />
      </View>

      {notFound || !reminder ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            title="Reminder not found"
            description="This reminder may have been deleted."
            testID="reminder-detail-not-found"
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: spacing['2xl'] }}
          keyboardShouldPersistTaps="handled"
        >
          <Text
            allowFontScaling
            style={[
              typography.caption,
              { color: colors.text.secondary, marginBottom: spacing.xs },
            ]}
          >
            Title
          </Text>
          <TextInput
            testID="reminder-title-input"
            accessibilityLabel="Reminder title"
            value={title}
            onChangeText={setTitle}
            placeholder="Reminder title"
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
            Notes
          </Text>
          <TextInput
            testID="reminder-notes-input"
            accessibilityLabel="Reminder notes"
            value={notes}
            onChangeText={setNotes}
            multiline
            numberOfLines={3}
            placeholder="Optional notes…"
            placeholderTextColor={colors.text.muted}
            style={[
              styles.notesInput,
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
            Priority
          </Text>
          <View style={[styles.chipGroup, { marginBottom: spacing.md }]}>
            {PRIORITIES.map((p) => (
              <Chip
                key={p}
                label={p}
                selected={priority === p}
                onPress={() => setPriority(p)}
                testID={`reminder-priority-${p}`}
              />
            ))}
          </View>

          <Card style={{ marginBottom: spacing.md }}>
            <Text
              allowFontScaling
              style={[typography.micro, { color: colors.text.secondary }]}
            >
              DUE DATE & NOTIFICATION
            </Text>
            <Text
              allowFontScaling
              testID="reminder-due-label"
              style={[
                typography.body,
                typography.tabularNums,
                { color: colors.text.primary, marginTop: spacing.xs },
              ]}
            >
              {dueAt ? formatDateTime(dueAt) : 'No due date set'}
            </Text>

            <View style={[styles.chipGroup, { marginTop: spacing.sm }]}>
              <Chip
                label="In 1 hour"
                onPress={() => setDueAt(Date.now() + HOUR_MS)}
                testID="reminder-due-1h"
              />
              <Chip
                label="Tomorrow 9 AM"
                onPress={() => setDueAt(getTomorrowNineAmMs())}
                testID="reminder-due-tomorrow"
              />
              <Chip
                label="Next Week"
                onPress={() => setDueAt(Date.now() + 7 * DAY_MS)}
                testID="reminder-due-week"
              />
              <Chip
                label="Clear"
                onPress={() => setDueAt(null)}
                testID="reminder-due-clear"
              />
            </View>

            <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
              {reminder.localNotificationId ? (
                <Button
                  testID="reminder-cancel-notification-button"
                  label="Cancel Scheduled Notification"
                  variant="secondary"
                  loading={isBusy}
                  onPress={() => void handleCancelNotification()}
                />
              ) : (
                <Button
                  testID="reminder-schedule-notification-button"
                  label="Schedule Local Notification"
                  variant="secondary"
                  loading={isBusy}
                  onPress={() => void handleScheduleNotification()}
                />
              )}
            </View>
          </Card>

          {feedback ? (
            <Text
              allowFontScaling
              testID="reminder-detail-feedback"
              style={[
                typography.caption,
                { color: colors.epistemic.verified, marginBottom: spacing.md },
              ]}
            >
              {feedback}
            </Text>
          ) : null}

          {errorMsg ? (
            <Text
              allowFontScaling
              testID="reminder-detail-error"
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
              testID="reminder-save-button"
              label="Save Reminder"
              onPress={handleSave}
            />
            <Button
              testID="reminder-delete-button"
              label="Delete Reminder"
              variant="danger"
              onPress={() => void handleDelete()}
            />
          </View>
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  input: {
    borderWidth: 1,
    minHeight: 48,
  },
  notesInput: {
    borderWidth: 1,
    minHeight: 90,
    textAlignVertical: 'top',
  },
  chipGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
