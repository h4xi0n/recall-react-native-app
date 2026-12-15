import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Layers } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Button, Card, Chip } from '@core/ui';
import { formatRelativeTime } from '@core/utils/date';
import type { MemoryRow } from '@db/schema';

export interface RecentMemoriesCardProps {
  readonly memories: readonly MemoryRow[];
  readonly onSelectMemory: (memoryId: string) => void;
  readonly onSeeAll: () => void;
}

export function RecentMemoriesCard({
  memories,
  onSelectMemory,
  onSeeAll,
}: RecentMemoriesCardProps): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();

  return (
    <Card testID="recent-memories-card">
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Layers size={16} color={colors.accent.violetSoft} />
          <Text
            allowFontScaling
            accessibilityRole="header"
            style={[typography.title, { color: colors.text.primary, marginLeft: spacing.xs }]}
          >
            Recent Memories
          </Text>
        </View>
        <Button
          testID="recent-memories-see-all"
          label="See All"
          variant="ghost"
          onPress={onSeeAll}
        />
      </View>

      {memories.length === 0 ? (
        <Text
          allowFontScaling
          style={[typography.body, { color: colors.text.secondary, marginTop: spacing.sm }]}
        >
          No recent memories yet.
        </Text>
      ) : (
        <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
          {memories.map((memory) => (
            <Pressable
              key={memory.id}
              testID={`recent-memory-item-${memory.id}`}
              onPress={() => onSelectMemory(memory.id)}
              accessibilityRole="button"
              accessibilityLabel={`Open memory ${memory.title}`}
              style={({ pressed }) => [
                styles.itemRow,
                {
                  minHeight: touchTarget.min,
                  borderRadius: radii.md,
                  backgroundColor: colors.bg.elevated,
                  borderColor: colors.border.hairline,
                  padding: spacing.md,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={styles.itemTopRow}>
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
                style={[typography.body, { color: colors.text.primary, marginTop: spacing.xs }]}
              >
                {memory.title}
              </Text>
              <Text
                allowFontScaling
                numberOfLines={2}
                style={[
                  typography.caption,
                  { color: colors.text.secondary, marginTop: 2 },
                ]}
              >
                {memory.summary}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemRow: {
    borderWidth: 1,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
