import React, { useMemo } from 'react';
import {
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
  type TextStyle,
} from 'react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { EpistemicBadge } from '@core/ui';
import type { ChatMessageRole } from '@db/repositories/chatRepository';
import type { ChatCitationRow } from '@db/schema';

export interface ChatBubbleProps {
  readonly id: string;
  readonly role: ChatMessageRole;
  readonly content: string;
  readonly isStreaming?: boolean;
  readonly isOfflineFallback?: boolean;
  readonly citations?: readonly ChatCitationRow[];
  readonly errorMessage?: string | null;
  readonly onOpenCitations?: (citations: readonly ChatCitationRow[]) => void;
  readonly testID?: string;
}

type InlineSegment =
  | { readonly type: 'text'; readonly value: string }
  | { readonly type: 'bold'; readonly value: string }
  | { readonly type: 'italic'; readonly value: string }
  | { readonly type: 'code'; readonly value: string }
  | { readonly type: 'link'; readonly label: string; readonly url: string };

const INLINE_TOKEN_REGEX =
  /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;

export function parseInlineMarkdown(text: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_TOKEN_REGEX)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, index) });
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      segments.push({ type: 'bold', value: token.slice(2, -2) });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      segments.push({ type: 'code', value: token.slice(1, -1) });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      segments.push({ type: 'italic', value: token.slice(1, -1) });
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch?.[1] && linkMatch[2]) {
        segments.push({
          type: 'link',
          label: linkMatch[1],
          url: linkMatch[2],
        });
      } else {
        segments.push({ type: 'text', value: token });
      }
    }
    lastIndex = index + token.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return segments;
}

function renderInlineSegments(
  segments: readonly InlineSegment[],
  baseStyle: TextStyle,
  codeBg: string,
  linkColor: string,
): React.ReactNode[] {
  return segments.map((seg, idx) => {
    switch (seg.type) {
      case 'bold':
        return (
          <Text key={idx} style={[baseStyle, styles.bold]}>
            {seg.value}
          </Text>
        );
      case 'italic':
        return (
          <Text key={idx} style={[baseStyle, styles.italic]}>
            {seg.value}
          </Text>
        );
      case 'code':
        return (
          <Text
            key={idx}
            style={[
              baseStyle,
              styles.inlineCode,
              { backgroundColor: codeBg },
            ]}
          >
            {seg.value}
          </Text>
        );
      case 'link':
        return (
          <Text
            key={idx}
            accessibilityRole="link"
            onPress={() => {
              void Linking.openURL(seg.url).catch(() => undefined);
            }}
            style={[baseStyle, styles.link, { color: linkColor }]}
          >
            {seg.label}
          </Text>
        );
      case 'text':
        return <Text key={idx}>{seg.value}</Text>;
    }
  });
}

export const ChatBubble = React.memo(function ChatBubble({
  role,
  content,
  isStreaming = false,
  isOfflineFallback = false,
  citations = [],
  errorMessage,
  onOpenCitations,
  testID,
}: ChatBubbleProps): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();
  const isUser = role === 'user';

  const lines = useMemo(() => content.split('\n'), [content]);

  const bubbleBackground = isUser
    ? colors.accent.violetTint
    : colors.bg.elevated;
  const bubbleBorder = isUser
    ? colors.accent.violet
    : colors.border.hairline;

  return (
    <View
      testID={testID}
      style={[
        styles.wrapper,
        isUser ? styles.wrapperUser : styles.wrapperAssistant,
        { marginBottom: spacing.md },
      ]}
    >
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: bubbleBackground,
            borderColor: bubbleBorder,
            borderRadius: radii.card,
            padding: spacing.md,
          },
        ]}
      >
        {!isUser && isOfflineFallback ? (
          <View style={{ marginBottom: spacing.xs }}>
            <EpistemicBadge
              tier="offline_match"
              testID={testID ? `${testID}-offline-badge` : undefined}
            />
          </View>
        ) : null}

        {lines.map((line, lineIdx) => {
          const trimmed = line.trimStart();
          const isBullet = /^[-*]\s+/.test(trimmed);
          const cleanLine = isBullet ? trimmed.replace(/^[-*]\s+/, '') : line;
          const segments = parseInlineMarkdown(cleanLine);

          if (line.length === 0) {
            return <View key={lineIdx} style={{ height: spacing.xs }} />;
          }

          return (
            <View
              key={lineIdx}
              style={isBullet ? styles.bulletRow : undefined}
            >
              {isBullet ? (
                <Text
                  allowFontScaling
                  style={[
                    typography.body,
                    styles.bulletDot,
                    { color: colors.accent.violetSoft },
                  ]}
                >
                  •
                </Text>
              ) : null}
              <Text
                allowFontScaling
                style={[
                  typography.body,
                  styles.textFlex,
                  { color: colors.text.primary },
                ]}
              >
                {renderInlineSegments(
                  segments,
                  { color: colors.text.primary },
                  colors.bg.subtle,
                  colors.accent.blueSoft,
                )}
              </Text>
            </View>
          );
        })}

        {isStreaming && content.length === 0 ? (
          <Text
            allowFontScaling
            style={[typography.caption, { color: colors.text.muted }]}
          >
            Thinking…
          </Text>
        ) : null}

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

        {!isUser && citations.length > 0 && onOpenCitations ? (
          <Pressable
            onPress={() => onOpenCitations(citations)}
            accessibilityRole="button"
            accessibilityLabel={`View ${citations.length} citations`}
            testID={testID ? `${testID}-citations-btn` : undefined}
            style={[
              styles.citationsBtn,
              {
                marginTop: spacing.sm,
                paddingHorizontal: spacing.sm,
                paddingVertical: spacing.xs,
                borderRadius: radii.pill,
                backgroundColor: colors.bg.subtle,
                borderColor: colors.border.hairline,
              },
            ]}
          >
            <Text
              allowFontScaling
              style={[typography.micro, { color: colors.accent.blueSoft }]}
            >
              {citations.length} {citations.length === 1 ? 'SOURCE' : 'SOURCES'}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  wrapperUser: {
    alignItems: 'flex-end',
  },
  wrapperAssistant: {
    alignItems: 'flex-start',
  },
  bubble: {
    maxWidth: '88%',
    borderWidth: 1,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  bulletDot: {
    lineHeight: 22,
  },
  textFlex: {
    flexShrink: 1,
  },
  bold: {
    fontWeight: '700',
  },
  italic: {
    fontStyle: 'italic',
  },
  inlineCode: {
    fontFamily: 'monospace',
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  link: {
    textDecorationLine: 'underline',
  },
  citationsBtn: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    minHeight: 32,
    justifyContent: 'center',
  },
});
