import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Calendar, CheckSquare, Receipt } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { useResponsiveLayout } from '@core/hooks/useResponsiveLayout';
import { Button, Card, Chip, EmptyState, Skeleton } from '@core/ui';
import { formatMinorCurrency } from '@core/utils/currency';
import { formatDateTime } from '@core/utils/date';
import type { MemoryCategory } from '@db/repositories/memoryRepository';
import type { RootStackScreenProps } from '@app/navigation/types';
import { RelatedMemoriesGraph } from '../components/RelatedMemoriesGraph';
import { useMemoryDetail } from '../hooks/useMemoryDetail';

const EDIT_CATEGORIES: readonly MemoryCategory[] = [
  'note',
  'expense',
  'reminder',
  'event',
  'document',
  'voice',
];

function parseTags(tagsJson: string): string[] {
  try {
    const parsed: unknown = JSON.parse(tagsJson);
    if (Array.isArray(parsed)) {
      return parsed.filter((t): t is string => typeof t === 'string');
    }
    return [];
  } catch {
    return [];
  }
}

export interface MemoryDetailContentProps {
  readonly memoryId: string;
  readonly onSelectMemory: (memoryId: string) => void;
  readonly onOpenExpense?: (expenseId: string) => void;
  readonly onOpenReminder?: (reminderId: string) => void;
  readonly onDeleted?: () => void;
}

export function MemoryDetailContent({
  memoryId,
  onSelectMemory,
  onOpenExpense,
  onOpenReminder,
  onDeleted,
}: MemoryDetailContentProps): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();
  const {
    state,
    isMutating,
    refresh,
    editMemory,
    deleteCurrentMemory,
    linkRelatedMemory,
    unlinkRelatedMemory,
  } = useMemoryDetail(memoryId);

  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSummary, setDraftSummary] = useState('');
  const [draftCategory, setDraftCategory] = useState<MemoryCategory>('note');
  const [draftTags, setDraftTags] = useState('');

  useEffect(() => {
    setIsEditing(false);
  }, [memoryId]);

  const handleStartEdit = useCallback(() => {
    if (state.status !== 'success') return;
    setDraftTitle(state.data.memory.title);
    setDraftSummary(state.data.memory.summary);
    setDraftCategory((state.data.memory.category as MemoryCategory) ?? 'note');
    setDraftTags(parseTags(state.data.memory.tagsJson).join(', '));
    setIsEditing(true);
  }, [state]);

  const handleSaveEdit = useCallback(async () => {
    const tags = draftTags
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    await editMemory({
      title: draftTitle.trim() || 'Untitled Memory',
      summary: draftSummary.trim(),
      category: draftCategory,
      tags,
    });
    setIsEditing(false);
  }, [draftCategory, draftSummary, draftTags, draftTitle, editMemory]);

  const handleDelete = useCallback(async () => {
    const deleted = await deleteCurrentMemory();
    if (deleted) {
      onDeleted?.();
    }
  }, [deleteCurrentMemory, onDeleted]);

  if (state.status === 'loading' || state.status === 'idle') {
    return (
      <View testID="memory-detail-loading" style={{ gap: spacing.md }}>
        <Skeleton height={36} width="70%" />
        <Skeleton height={120} borderRadius={radii.card} />
        <Skeleton height={140} borderRadius={radii.card} />
      </View>
    );
  }

  if (state.status === 'error') {
    return (
      <Card testID="memory-detail-error" style={{ borderColor: colors.status.error }}>
        <Text allowFontScaling style={[typography.title, { color: colors.status.error }]}>
          Failed to load memory
        </Text>
        <Text
          allowFontScaling
          style={[typography.body, { color: colors.text.secondary, marginTop: spacing.xs }]}
        >
          {state.error.message}
        </Text>
        <Button
          testID="memory-detail-retry"
          label="Retry"
          variant="secondary"
          onPress={() => {
            void refresh();
          }}
          style={{ marginTop: spacing.md }}
        />
      </Card>
    );
  }

  if (state.status === 'empty') {
    return (
      <EmptyState
        testID="memory-detail-empty"
        title="Memory not found"
        description="This memory may have been deleted."
      />
    );
  }

  const { memory, capture, expenses, reminders, events, relatedMemories, linkCandidates } =
    state.data;
  const tags = parseTags(memory.tagsJson);

  return (
    <View testID="memory-detail-success" style={{ gap: spacing.lg }}>
      <Card elevated>
        {isEditing ? (
          <View testID="memory-detail-edit-form" style={{ gap: spacing.md }}>
            <Text allowFontScaling style={[typography.micro, { color: colors.text.secondary }]}>
              EDIT MEMORY
            </Text>
            <TextInput
              testID="memory-edit-title-input"
              value={draftTitle}
              onChangeText={setDraftTitle}
              placeholder="Title"
              placeholderTextColor={colors.text.muted}
              style={[
                typography.title,
                styles.input,
                {
                  color: colors.text.primary,
                  backgroundColor: colors.bg.surface,
                  borderColor: colors.border.hairline,
                  borderRadius: radii.md,
                  padding: spacing.md,
                },
              ]}
            />
            <TextInput
              testID="memory-edit-summary-input"
              value={draftSummary}
              onChangeText={setDraftSummary}
              placeholder="Summary"
              placeholderTextColor={colors.text.muted}
              multiline
              style={[
                typography.body,
                styles.input,
                {
                  color: colors.text.primary,
                  backgroundColor: colors.bg.surface,
                  borderColor: colors.border.hairline,
                  borderRadius: radii.md,
                  padding: spacing.md,
                  minHeight: 80,
                },
              ]}
            />
            <View style={styles.chipWrap}>
              {EDIT_CATEGORIES.map((cat) => (
                <Chip
                  key={cat}
                  label={cat}
                  selected={draftCategory === cat}
                  onPress={() => setDraftCategory(cat)}
                  testID={`memory-edit-category-${cat}`}
                />
              ))}
            </View>
            <TextInput
              testID="memory-edit-tags-input"
              value={draftTags}
              onChangeText={setDraftTags}
              placeholder="Tags (comma-separated)"
              placeholderTextColor={colors.text.muted}
              style={[
                typography.body,
                styles.input,
                {
                  color: colors.text.primary,
                  backgroundColor: colors.bg.surface,
                  borderColor: colors.border.hairline,
                  borderRadius: radii.md,
                  padding: spacing.md,
                },
              ]}
            />
            <View style={[styles.actionRow, { gap: spacing.sm }]}>
              <Button
                testID="memory-edit-save-btn"
                label="Save"
                loading={isMutating}
                onPress={() => {
                  void handleSaveEdit();
                }}
                style={{ flex: 1 }}
              />
              <Button
                testID="memory-edit-cancel-btn"
                label="Cancel"
                variant="secondary"
                onPress={() => setIsEditing(false)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : (
          <View style={{ gap: spacing.sm }}>
            <View style={styles.metaRow}>
              <Chip label={memory.category} />
              {memory.sourceLabel ? <Chip label={memory.sourceLabel} /> : null}
              {memory.aurxDocumentId ? <Chip label="Synced" selected /> : null}
            </View>

            <Text
              allowFontScaling
              accessibilityRole="header"
              testID="memory-detail-title"
              style={[typography.display, { color: colors.text.primary }]}
            >
              {memory.title}
            </Text>

            <Text
              allowFontScaling
              style={[
                typography.caption,
                typography.tabularNums,
                { color: colors.text.muted },
              ]}
            >
              Created {formatDateTime(memory.createdAt)}
            </Text>

            <Text
              allowFontScaling
              testID="memory-detail-summary"
              style={[typography.body, { color: colors.text.secondary }]}
            >
              {memory.summary}
            </Text>

            {memory.body && memory.body !== memory.summary ? (
              <View
                style={[
                  styles.bodyBox,
                  {
                    backgroundColor: colors.bg.surface,
                    borderColor: colors.border.hairline,
                    borderRadius: radii.md,
                    padding: spacing.md,
                    marginTop: spacing.xs,
                  },
                ]}
              >
                <Text
                  allowFontScaling
                  testID="memory-detail-body"
                  style={[typography.body, { color: colors.text.primary }]}
                >
                  {memory.body}
                </Text>
              </View>
            ) : null}

            {tags.length > 0 ? (
              <View style={[styles.chipWrap, { marginTop: spacing.xs }]}>
                {tags.map((tag) => (
                  <Chip key={tag} label={`#${tag}`} />
                ))}
              </View>
            ) : null}

            <View style={[styles.actionRow, { marginTop: spacing.md, gap: spacing.sm }]}>
              <Button
                testID="memory-detail-edit-btn"
                label="Edit"
                variant="secondary"
                onPress={handleStartEdit}
                style={{ flex: 1 }}
              />
              <Button
                testID="memory-detail-delete-btn"
                label="Delete"
                variant="danger"
                loading={isMutating}
                onPress={() => {
                  void handleDelete();
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        )}
      </Card>

      {capture ? (
        <Card testID="memory-detail-capture-card">
          <Text allowFontScaling style={[typography.micro, { color: colors.text.secondary }]}>
            SOURCE CAPTURE
          </Text>
          <Text
            allowFontScaling
            style={[typography.body, { color: colors.text.primary, marginTop: spacing.xs }]}
          >
            Kind: {capture.kind} · Status: {capture.processingStatus}
          </Text>
          {capture.mimeType ? (
            <Text
              allowFontScaling
              style={[typography.caption, { color: colors.text.secondary, marginTop: 2 }]}
            >
              MIME: {capture.mimeType}
            </Text>
          ) : null}
        </Card>
      ) : null}

      {expenses.length > 0 ? (
        <Card testID="memory-detail-expenses-card">
          <View style={styles.sectionHeader}>
            <Receipt size={16} color={colors.epistemic.verified} />
            <Text
              allowFontScaling
              style={[typography.title, { color: colors.text.primary, marginLeft: spacing.xs }]}
            >
              Extracted Expenses
            </Text>
          </View>
          <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
            {expenses.map((expense) => (
              <Card
                key={expense.id}
                elevated
                onPress={onOpenExpense ? () => onOpenExpense(expense.id) : undefined}
                testID={`memory-detail-expense-${expense.id}`}
              >
                <Text allowFontScaling style={[typography.body, { color: colors.text.primary }]}>
                  {expense.merchant}
                </Text>
                <Text
                  allowFontScaling
                  style={[
                    typography.title,
                    typography.tabularNums,
                    { color: colors.epistemic.verified, marginTop: 2 },
                  ]}
                >
                  {formatMinorCurrency(expense.amountMinor, expense.currency)}
                </Text>
              </Card>
            ))}
          </View>
        </Card>
      ) : null}

      {reminders.length > 0 ? (
        <Card testID="memory-detail-reminders-card">
          <View style={styles.sectionHeader}>
            <CheckSquare size={16} color={colors.accent.blueSoft} />
            <Text
              allowFontScaling
              style={[typography.title, { color: colors.text.primary, marginLeft: spacing.xs }]}
            >
              Extracted Reminders
            </Text>
          </View>
          <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
            {reminders.map((reminder) => (
              <Card
                key={reminder.id}
                elevated
                onPress={onOpenReminder ? () => onOpenReminder(reminder.id) : undefined}
                testID={`memory-detail-reminder-${reminder.id}`}
              >
                <Text allowFontScaling style={[typography.body, { color: colors.text.primary }]}>
                  {reminder.title}
                </Text>
                <Text
                  allowFontScaling
                  style={[typography.caption, { color: colors.text.secondary, marginTop: 2 }]}
                >
                  Status: {reminder.status}
                  {reminder.dueAt ? ` · Due ${formatDateTime(reminder.dueAt)}` : ''}
                </Text>
              </Card>
            ))}
          </View>
        </Card>
      ) : null}

      {events.length > 0 ? (
        <Card testID="memory-detail-events-card">
          <View style={styles.sectionHeader}>
            <Calendar size={16} color={colors.accent.violetSoft} />
            <Text
              allowFontScaling
              style={[typography.title, { color: colors.text.primary, marginLeft: spacing.xs }]}
            >
              Extracted Events
            </Text>
          </View>
          <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
            {events.map((event) => (
              <Card key={event.id} elevated testID={`memory-detail-event-${event.id}`}>
                <Text allowFontScaling style={[typography.body, { color: colors.text.primary }]}>
                  {event.title}
                </Text>
                <Text
                  allowFontScaling
                  style={[
                    typography.caption,
                    typography.tabularNums,
                    { color: colors.text.secondary, marginTop: 2 },
                  ]}
                >
                  {formatDateTime(event.startAt)}
                  {event.location ? ` · ${event.location}` : ''}
                </Text>
              </Card>
            ))}
          </View>
        </Card>
      ) : null}

      <RelatedMemoriesGraph
        currentTitle={memory.title}
        relatedMemories={relatedMemories}
        linkCandidates={linkCandidates}
        onSelectMemory={onSelectMemory}
        onLinkMemory={(toId, rel) => {
          void linkRelatedMemory(toId, rel);
        }}
        onUnlinkMemory={(relId, rel, dir) => {
          void unlinkRelatedMemory(relId, rel, dir);
        }}
      />
    </View>
  );
}

export function MemoryDetailScreen({
  navigation,
  route,
}: RootStackScreenProps<'MemoryDetail'>): React.JSX.Element {
  const { colors, spacing } = useTheme();
  const { insets, contentMaxWidth } = useResponsiveLayout();

  return (
    <ScrollView
      testID="memory-detail-screen"
      style={[styles.container, { backgroundColor: colors.bg.canvas }]}
      contentContainerStyle={{
        paddingTop: insets.top + spacing.md,
        paddingBottom: insets.bottom + spacing['2xl'],
        paddingHorizontal: spacing.lg,
      }}
    >
      <View
        style={[
          styles.inner,
          contentMaxWidth ? { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' } : null,
        ]}
      >
        <View style={{ marginBottom: spacing.md, alignItems: 'flex-start' }}>
          <Button
            testID="memory-detail-back-btn"
            label="Back"
            variant="ghost"
            onPress={() => navigation.goBack()}
          />
        </View>

        <MemoryDetailContent
          memoryId={route.params.memoryId}
          onSelectMemory={(nextId) => navigation.push('MemoryDetail', { memoryId: nextId })}
          onOpenExpense={(expenseId) =>
            navigation.navigate('ExpenseDetailModal', { expenseId })
          }
          onOpenReminder={(reminderId) =>
            navigation.navigate('ReminderDetailModal', { reminderId })
          }
          onDeleted={() => navigation.goBack()}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  inner: {
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  bodyBox: {
    borderWidth: 1,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    borderWidth: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
