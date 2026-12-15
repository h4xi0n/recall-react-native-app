import React, { useCallback } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@core/theme/ThemeContext';
import { Button, Card, EpistemicBadge, type EpistemicTier } from '@core/ui';
import type { ChatCitationRow } from '@db/schema';

export interface CitationDrawerProps {
  readonly visible: boolean;
  readonly citations: readonly ChatCitationRow[];
  readonly isOfflineFallback?: boolean;
  readonly onClose: () => void;
  readonly onOpenMemory: (memoryId: string) => void;
  readonly testID?: string;
}

function resolveBadgeTier(
  citation: ChatCitationRow,
  isOfflineFallback: boolean,
): EpistemicTier {
  if (isOfflineFallback && citation.epistemicTier === 'unknown') {
    return 'offline_match';
  }
  switch (citation.epistemicTier) {
    case 'verified':
    case 'evidence_backed':
    case 'inference':
    case 'unknown':
      return citation.epistemicTier;
    default:
      return 'unknown';
  }
}

function formatLocationLabel(citation: ChatCitationRow): string | null {
  if (!citation.filePath) {
    return null;
  }
  if (citation.startLine !== null && citation.endLine !== null) {
    return `${citation.filePath}:${citation.startLine}-${citation.endLine}`;
  }
  if (citation.startLine !== null) {
    return `${citation.filePath}:${citation.startLine}`;
  }
  return citation.filePath;
}

export function CitationDrawer({
  visible,
  citations,
  isOfflineFallback = false,
  onClose,
  onOpenMemory,
  testID,
}: CitationDrawerProps): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();
  const insets = useSafeAreaInsets();

  const keyExtractor = useCallback((item: ChatCitationRow) => item.id, []);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<ChatCitationRow>) => {
      const tier = resolveBadgeTier(item, isOfflineFallback);
      const location = formatLocationLabel(item);

      return (
        <Card
          elevated
          testID={`citation-item-${item.id}`}
          style={{ marginBottom: spacing.md }}
        >
          <View style={styles.cardHeader}>
            <EpistemicBadge tier={tier} />
            {item.score !== null ? (
              <Text
                allowFontScaling
                style={[
                  typography.caption,
                  typography.tabularNums,
                  { color: colors.text.muted },
                ]}
              >
                {`Score ${(item.score * 100).toFixed(0)}%`}
              </Text>
            ) : null}
          </View>

          {location ? (
            <Text
              allowFontScaling
              numberOfLines={1}
              style={[
                typography.mono,
                { color: colors.accent.blueSoft, marginTop: spacing.sm },
              ]}
            >
              {location}
            </Text>
          ) : null}

          <Text
            allowFontScaling
            style={[
              typography.body,
              { color: colors.text.secondary, marginTop: spacing.xs },
            ]}
          >
            {item.excerpt}
          </Text>

          {item.memoryId ? (
            <Button
              label="View Memory"
              variant="secondary"
              onPress={() => {
                onClose();
                if (item.memoryId) {
                  onOpenMemory(item.memoryId);
                }
              }}
              testID={`citation-open-memory-${item.memoryId}`}
              style={{ marginTop: spacing.md }}
            />
          ) : null}
        </Card>
      );
    },
    [
      colors.accent.blueSoft,
      colors.text.muted,
      colors.text.secondary,
      isOfflineFallback,
      onClose,
      onOpenMemory,
      spacing.md,
      spacing.sm,
      spacing.xs,
      typography.body,
      typography.caption,
      typography.mono,
      typography.tabularNums,
    ],
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View testID={testID} style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close citations"
          onPress={onClose}
          style={styles.backdropDismiss}
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.bg.surface,
              borderTopLeftRadius: radii.modal,
              borderTopRightRadius: radii.modal,
              borderColor: colors.border.hairline,
              paddingTop: spacing.lg,
              paddingHorizontal: spacing.lg,
              paddingBottom: Math.max(insets.bottom, spacing.lg),
            },
          ]}
        >
          <View style={styles.sheetHeader}>
            <Text
              allowFontScaling
              accessibilityRole="header"
              style={[typography.title, { color: colors.text.primary }]}
            >
              {`Sources (${citations.length})`}
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close sources drawer"
              testID="citation-drawer-close"
              style={[
                styles.closeButton,
                { minWidth: touchTarget.min, minHeight: touchTarget.min },
              ]}
            >
              <Text
                allowFontScaling
                style={[typography.body, { color: colors.accent.violetSoft }]}
              >
                Close
              </Text>
            </Pressable>
          </View>

          <FlatList
            data={citations}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            contentContainerStyle={{ paddingBottom: spacing.md }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'flex-end',
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    maxHeight: '78%',
    borderTopWidth: 1,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  closeButton: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
