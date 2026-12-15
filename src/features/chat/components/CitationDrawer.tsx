import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@core/theme/ThemeContext';
import { Button, Card, EpistemicBadge, type EpistemicTier } from '@core/ui';
import type { ChatCitationRow } from '@db/schema';

export interface CitationDrawerProps {
  readonly visible: boolean;
  readonly citations: readonly ChatCitationRow[];
  readonly isOfflineFallback: boolean;
  readonly onClose: () => void;
  readonly onOpenMemory: (memoryId: string) => void;
  readonly testID?: string;
}

export function CitationDrawer({
  visible,
  citations,
  isOfflineFallback,
  onClose,
  onOpenMemory,
  testID,
}: CitationDrawerProps): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      testID={testID ?? 'citation-drawer'}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.bg.surface,
              borderColor: colors.border.hairline,
              borderTopLeftRadius: radii.modal,
              borderTopRightRadius: radii.modal,
              paddingTop: spacing.lg,
              paddingHorizontal: spacing.lg,
              paddingBottom: Math.max(insets.bottom, spacing.lg),
            },
          ]}
        >
          <View style={styles.headerRow}>
            <Text
              allowFontScaling
              accessibilityRole="header"
              style={[typography.title, { color: colors.text.primary }]}
            >
              Sources & Citations ({citations.length})
            </Text>
            <Button
              label="Close"
              variant="ghost"
              onPress={onClose}
              testID="citation-drawer-close"
            />
          </View>

          <ScrollView
            style={{ marginTop: spacing.md }}
            contentContainerStyle={{ gap: spacing.sm }}
          >
            {citations.map((cit) => {
              const tier: EpistemicTier = isOfflineFallback
                ? 'offline_match'
                : (cit.epistemicTier as EpistemicTier);
              const locationLabel = cit.filePath
                ? `${cit.filePath}${
                    cit.startLine != null
                      ? `:${cit.startLine}${cit.endLine != null ? `-${cit.endLine}` : ''}`
                      : ''
                  }`
                : 'Local Memory';

              return (
                <Card
                  key={cit.id}
                  elevated
                  onPress={
                    cit.memoryId
                      ? () => {
                          onClose();
                          onOpenMemory(cit.memoryId!);
                        }
                      : undefined
                  }
                  testID={`citation-item-${cit.id}`}
                >
                  <View style={styles.citHeader}>
                    <EpistemicBadge tier={tier} />
                    {cit.score != null ? (
                      <Text
                        allowFontScaling
                        style={[
                          typography.caption,
                          typography.tabularNums,
                          { color: colors.text.muted },
                        ]}
                      >
                        Score: {cit.score.toFixed(2)}
                      </Text>
                    ) : null}
                  </View>

                  <Text
                    allowFontScaling
                    numberOfLines={1}
                    style={[
                      typography.mono,
                      { color: colors.accent.blueSoft, marginTop: spacing.xs },
                    ]}
                  >
                    {locationLabel}
                  </Text>

                  <Text
                    allowFontScaling
                    style={[
                      typography.body,
                      { color: colors.text.secondary, marginTop: spacing.xs },
                    ]}
                  >
                    {cit.excerpt}
                  </Text>
                </Card>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  sheet: {
    maxHeight: '75%',
    borderTopWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  citHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
