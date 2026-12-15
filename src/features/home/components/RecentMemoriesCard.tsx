import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import type { MemoryRow } from '@db/schema';
import { useTheme } from '@core/theme/ThemeContext';
import { Card, Chip } from '@core/ui';
import { formatRelativeTime } from '@core/utils/date';

export interface RecentMemoriesCardProps {
  readonly memories: readonly MemoryRow[];
  readonly onSelectMemory: (memoryId: string) => void;
  readonly onSeeAll: () => void;
  readonly testID?: string;
}

export function RecentMemoriesCard({
  memories,
  onSelectMemory,
  onSeeAll,
  testID = 'recent-memories-card',
}: RecentMemoriesCardProps): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();

  return (
    <Card testID={testID}>
      <View style={styles.headerRow}>
        <Text
          allowFontScaling
          accessibilityRole="header"
          style={[typography.title, { color: colors.text.primary }]}
        >
          Recent Memories
        </Text>
        <Pressable
          testID="recent-memories-see-all"
          onPress={onSeeAll}
          accessibilityRole="button"
          accessibilityLabel="See all memories in Timeline"
          style={[styles.seeAllBtn, { minHeight: touchTarget.min }]}
        >
          <Text allowFontScaling style={[typography.caption, { color: colors.accent.blueSoft }]}>
            See All
          </Text>
          <ChevronRight size={16} color={colors.accent.blueSoft} />
        </Pressable>
      </View>

      <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
        {memories.map((memory) => (
          <Pressable
            key={memory.id}
            testID={`recent-memory-item-${memory.id}`}
            onPress={() => onSelectMemory(memory.id)}
            accessibilityRole="button"
            accessibilityLabel={`Open memory ${memory.title}`}
            style={[
              styles.memoryRow,
              {
                minHeight: touchTarget.min,
                borderRadius: radii.md,
                backgroundColor: colors.bg.elevated,
                borderColor: colors.border.hairline,
                padding: spacing.md,
              },
            ]}
          >
            <View style={styles.memoryMetaRow}>
              <Chip label={memory.category} />
              <Text
                allowFontScaling
                style={[
                  typography.caption,
                  typography.tabularNums,
                  { color: colors.text.muted },
                ]}
              >
                {formatRelativeTime(memory.createdAt)}
              </Text>
            </View>
            <Text
              allowFontScaling
              numberOfLines={1}
              style={[typography.body, styles.memoryTitle, { color: colors.text.primary, marginTop: spacing.xs }]}
            >
              {memory.title}
            </Text>
            <Text
              allowFontScaling
              numberOfLines={2}
              style={[typography.caption, { color: colors.text.secondary, marginTop: 2 }]}
            >
              {memory.summary}
            </Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  memoryRow: {
    borderWidth: 1,
  },
  memoryMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  memoryTitle: {
    fontWeight: '600',
  },
});
