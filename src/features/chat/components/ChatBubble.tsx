import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BookOpen } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { EpistemicBadge, type EpistemicTier } from '@core/ui';
import type { ChatCitationRow } from '@db/schema';

export interface ChatBubbleProps {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly isStreaming: boolean;
  readonly isOfflineFallback: boolean;
  readonly citations: readonly ChatCitationRow[];
  readonly errorMessage?: string | null;
  readonly onOpenCitations: (citations: readonly ChatCitationRow[]) => void;
  readonly testID?: string;
}

export function ChatBubble({
  role,
  content,
  isStreaming,
  isOfflineFallback,
  citations,
  errorMessage,
  onOpenCitations,
  testID,
}: ChatBubbleProps): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();
  const isUser = role === 'user';

  const topTier: EpistemicTier = isOfflineFallback
    ? 'offline_match'
    : ((citations[0]?.epistemicTier as EpistemicTier | undefined) ?? 'inference');

  return (
    <View
      testID={testID}
      style={[
        styles.wrapper,
        {
          alignItems: isUser ? 'flex-end' : 'flex-start',
          marginBottom: spacing.md,
        },
      ]}
    >
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: isUser
              ? colors.accent.violetTint
              : colors.bg.elevated,
            borderColor: isUser
              ? colors.accent.violet
              : colors.border.hairline,
            borderRadius: radii.card,
            padding: spacing.md,
          },
        ]}
      >
        {!isUser ? (
          <View style={[styles.metaRow, { marginBottom: spacing.xs }]}>
            <EpistemicBadge tier={topTier} />
            {isStreaming ? (
              <Text
                allowFontScaling
                style={[typography.micro, { color: colors.accent.violetSoft }]}
              >
                STREAMING
              </Text>
            ) : null}
          </View>
        ) : null}

        <Text
          allowFontScaling
          style={[typography.body, { color: colors.text.primary }]}
        >
          {content || (isStreaming ? 'Thinking…' : '')}
        </Text>

        {errorMessage ? (
          <Text
            allowFontScaling
            style={[
              typography.caption,
              { color: colors.status.error, marginTop: spacing.xs },
            ]}
          >
            {errorMessage}
          </Text>
        ) : null}

        {!isUser && citations.length > 0 ? (
          <Pressable
            onPress={() => onOpenCitations(citations)}
            accessibilityRole="button"
            accessibilityLabel={`View ${citations.length} source citations`}
            testID={testID ? `${testID}-citations` : 'chat-bubble-citations'}
            style={[
              styles.citationPill,
              {
                minHeight: touchTarget.min,
                borderRadius: radii.md,
                backgroundColor: colors.bg.subtle,
                borderColor: colors.border.hairline,
                paddingHorizontal: spacing.md,
                marginTop: spacing.sm,
              },
            ]}
          >
            <BookOpen size={14} color={colors.accent.blueSoft} />
            <Text
              allowFontScaling
              style={[
                typography.caption,
                { color: colors.accent.blueSoft, marginLeft: spacing.xs },
              ]}
            >
              {citations.length} Source{citations.length === 1 ? '' : 's'}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  bubble: {
    maxWidth: '88%',
    borderWidth: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  citationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderWidth: 1,
  },
});
