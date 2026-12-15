import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GitBranch, Link2, Unlink } from 'lucide-react-native';
import type {
  MemoryRelationType,
  RelatedMemoryResult,
} from '@db/repositories/memoryRepository';
import type { MemoryRow } from '@db/schema';
import { useTheme } from '@core/theme/ThemeContext';
import { Button, Card, Chip } from '@core/ui';

export interface RelatedMemoriesGraphProps {
  readonly currentTitle: string;
  readonly relatedMemories: readonly RelatedMemoryResult[];
  readonly linkCandidates: readonly MemoryRow[];
  readonly onSelectMemory: (memoryId: string) => void;
  readonly onLinkMemory: (
    toMemoryId: string,
    relationType: MemoryRelationType,
  ) => void;
  readonly onUnlinkMemory: (
    relatedMemoryId: string,
    relationType: MemoryRelationType,
    direction: 'outgoing' | 'incoming',
  ) => void;
  readonly testID?: string;
}

const RELATION_LABEL: Record<string, string> = {
  related_to: 'Related',
  follow_up_of: 'Follow-up',
  mentions: 'Mentions',
  duplicate_of: 'Duplicate',
};

export function RelatedMemoriesGraph({
  currentTitle,
  relatedMemories,
  linkCandidates,
  onSelectMemory,
  onLinkMemory,
  onUnlinkMemory,
  testID = 'related-memories-graph',
}: RelatedMemoriesGraphProps): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();
  const [showLinkPicker, setShowLinkPicker] = useState(false);

  return (
    <Card testID={testID}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <GitBranch size={16} color={colors.accent.violetSoft} />
          <Text
            allowFontScaling
            accessibilityRole="header"
            style={[
              typography.title,
              { color: colors.text.primary, marginLeft: spacing.xs },
            ]}
          >
            Related Memories
          </Text>
        </View>

        {linkCandidates.length > 0 ? (
          <Button
            label={showLinkPicker ? 'Done' : 'Link Memory'}
            variant="secondary"
            onPress={() => setShowLinkPicker((prev) => !prev)}
            testID="related-memories-toggle-picker"
          />
        ) : null}
      </View>

      <View
        style={[
          styles.rootNode,
          {
            marginTop: spacing.md,
            borderRadius: radii.md,
            backgroundColor: colors.accent.violetTint,
            borderColor: colors.accent.violet,
            padding: spacing.sm,
          },
        ]}
      >
        <Text
          allowFontScaling
          numberOfLines={1}
          style={[typography.caption, { color: colors.accent.violetSoft }]}
        >
          Current: {currentTitle}
        </Text>
      </View>

      {relatedMemories.length === 0 ? (
        <Text
          allowFontScaling
          testID="related-memories-empty"
          style={[
            typography.body,
            { color: colors.text.secondary, marginTop: spacing.md },
          ]}
        >
          No linked memories yet.
        </Text>
      ) : (
        <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
          {relatedMemories.map((item) => {
            const relationLabel =
              RELATION_LABEL[item.link.relationType] ?? item.link.relationType;
            const arrow = item.direction === 'outgoing' ? '→' : '←';

            return (
              <View
                key={item.link.id}
                testID={`related-memory-node-${item.memory.id}`}
                style={[
                  styles.edgeRow,
                  {
                    borderRadius: radii.md,
                    backgroundColor: colors.bg.elevated,
                    borderColor: colors.border.hairline,
                    padding: spacing.sm,
                  },
                ]}
              >
                <Pressable
                  onPress={() => onSelectMemory(item.memory.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open related memory ${item.memory.title}`}
                  style={[styles.edgeContent, { minHeight: touchTarget.min }]}
                >
                  <View style={styles.edgeBadges}>
                    <Chip label={`${arrow} ${relationLabel}`} />
                    <Chip label={item.memory.category} />
                  </View>
                  <Text
                    allowFontScaling
                    numberOfLines={1}
                    style={[
                      typography.body,
                      styles.edgeTitle,
                      { color: colors.text.primary, marginTop: spacing.xs },
                    ]}
                  >
                    {item.memory.title}
                  </Text>
                </Pressable>

                <Pressable
                  testID={`unlink-memory-${item.memory.id}`}
                  onPress={() =>
                    onUnlinkMemory(
                      item.memory.id,
                      item.link.relationType as MemoryRelationType,
                      item.direction,
                    )
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Unlink ${item.memory.title}`}
                  style={[
                    styles.unlinkBtn,
                    { minWidth: touchTarget.min, minHeight: touchTarget.min },
                  ]}
                >
                  <Unlink size={16} color={colors.text.muted} />
                </Pressable>
              </View>
            );
          })}
        </View>
      )}

      {showLinkPicker && linkCandidates.length > 0 ? (
        <View
          testID="related-memories-picker"
          style={[
            styles.pickerBox,
            {
              marginTop: spacing.md,
              borderTopColor: colors.border.hairline,
              paddingTop: spacing.md,
              gap: spacing.xs,
            },
          ]}
        >
          <Text
            allowFontScaling
            style={[typography.micro, { color: colors.text.secondary }]}
          >
            SELECT MEMORY TO LINK
          </Text>
          {linkCandidates.slice(0, 5).map((candidate) => (
            <Pressable
              key={candidate.id}
              testID={`link-candidate-${candidate.id}`}
              onPress={() => {
                onLinkMemory(candidate.id, 'related_to');
                setShowLinkPicker(false);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Link to ${candidate.title}`}
              style={[
                styles.candidateRow,
                {
                  minHeight: touchTarget.min,
                  borderRadius: radii.md,
                  backgroundColor: colors.bg.subtle,
                  paddingHorizontal: spacing.md,
                },
              ]}
            >
              <Link2 size={15} color={colors.accent.blueSoft} />
              <Text
                allowFontScaling
                numberOfLines={1}
                style={[
                  typography.body,
                  { color: colors.text.primary, marginLeft: spacing.sm, flex: 1 },
                ]}
              >
                {candidate.title}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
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
  rootNode: {
    borderWidth: 1,
  },
  edgeRow: {
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  edgeContent: {
    flex: 1,
    justifyContent: 'center',
  },
  edgeBadges: {
    flexDirection: 'row',
    gap: 6,
  },
  edgeTitle: {
    fontWeight: '600',
  },
  unlinkBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerBox: {
    borderTopWidth: 1,
  },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
