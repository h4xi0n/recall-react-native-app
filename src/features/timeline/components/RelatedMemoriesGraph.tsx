import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Link2 } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Button, Card, Chip } from '@core/ui';
import type {
  MemoryRelationType,
  RelatedMemoryResult,
} from '@db/repositories/memoryRepository';
import type { MemoryRow } from '@db/schema';

export interface RelatedMemoriesGraphProps {
  readonly currentTitle: string;
  readonly relatedMemories: readonly RelatedMemoryResult[];
  readonly linkCandidates: readonly MemoryRow[];
  readonly onSelectMemory: (memoryId: string) => void;
  readonly onLinkMemory: (toId: string, relation: MemoryRelationType) => void;
  readonly onUnlinkMemory: (
    relatedId: string,
    relation: MemoryRelationType,
    direction: 'outgoing' | 'incoming',
  ) => void;
}

export function RelatedMemoriesGraph({
  currentTitle,
  relatedMemories,
  linkCandidates,
  onSelectMemory,
  onLinkMemory,
  onUnlinkMemory,
}: RelatedMemoriesGraphProps): React.JSX.Element {
  const { colors, spacing, typography } = useTheme();

  return (
    <Card testID="related-memories-graph">
      <View style={styles.headerRow}>
        <Link2 size={16} color={colors.accent.violetSoft} />
        <Text
          allowFontScaling
          style={[typography.title, { color: colors.text.primary, marginLeft: spacing.xs }]}
        >
          Related Memories
        </Text>
      </View>

      <Text
        allowFontScaling
        numberOfLines={1}
        style={[typography.caption, { color: colors.text.muted, marginTop: spacing.xs }]}
      >
        Connected to: {currentTitle}
      </Text>

      {relatedMemories.length === 0 ? (
        <Text
          allowFontScaling
          style={[typography.body, { color: colors.text.secondary, marginTop: spacing.sm }]}
        >
          No linked memories yet.
        </Text>
      ) : (
        <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
          {relatedMemories.map((rel) => {
            const relType = rel.link.relationType as MemoryRelationType;
            return (
              <Card
                key={`${rel.memory.id}-${relType}-${rel.direction}`}
                elevated
                onPress={() => onSelectMemory(rel.memory.id)}
                testID={`related-memory-${rel.memory.id}`}
              >
                <View style={styles.relRow}>
                  <View style={styles.relContent}>
                    <Chip label={relType.replace(/_/g, ' ')} />
                    <Text
                      allowFontScaling
                      numberOfLines={1}
                      style={[
                        typography.body,
                        { color: colors.text.primary, marginTop: spacing.xs },
                      ]}
                    >
                      {rel.memory.title}
                    </Text>
                  </View>
                  <Button
                    label="Unlink"
                    variant="ghost"
                    onPress={() =>
                      onUnlinkMemory(rel.memory.id, relType, rel.direction)
                    }
                    testID={`unlink-memory-${rel.memory.id}`}
                  />
                </View>
              </Card>
            );
          })}
        </View>
      )}

      {linkCandidates.length > 0 ? (
        <View style={{ marginTop: spacing.md, gap: spacing.xs }}>
          <Text allowFontScaling style={[typography.micro, { color: colors.text.muted }]}>
            SUGGESTED LINKS
          </Text>
          <View style={[styles.candidateRow, { gap: spacing.xs }]}>
            {linkCandidates.slice(0, 3).map((candidate) => (
              <Chip
                key={candidate.id}
                label={`+ ${candidate.title.slice(0, 22)}`}
                onPress={() => onLinkMemory(candidate.id, 'related_to')}
                testID={`link-candidate-${candidate.id}`}
              />
            ))}
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  relRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  relContent: {
    flex: 1,
    alignItems: 'flex-start',
  },
  candidateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
