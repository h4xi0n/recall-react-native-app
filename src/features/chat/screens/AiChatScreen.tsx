import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { FlashList, type ListRenderItemInfo as FlashListRenderItemInfo } from '@shopify/flash-list';
import { useResponsiveLayout } from '@core/hooks/useResponsiveLayout';
import { useTheme } from '@core/theme/ThemeContext';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ResponsivePane,
  Skeleton,
} from '@core/ui';
import { formatRelativeTime } from '@core/utils/date';
import type { ChatCitationRow, ChatSessionRow } from '@db/schema';
import type { MainTabScreenProps } from '@app/navigation/types';
import { AgentStepTelemetry } from '../components/AgentStepTelemetry';
import { ChatBubble } from '../components/ChatBubble';
import { CitationDrawer } from '../components/CitationDrawer';
import { HitlApprovalCard } from '../components/HitlApprovalCard';
import {
  useChatSession,
  type ChatMessageWithMeta,
} from '../hooks/useChatSession';

export function AiChatScreen({
  navigation,
  route,
}: MainTabScreenProps<'ChatTab'>): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();
  const { insets, isExpanded } = useResponsiveLayout();
  const initialSessionId = route.params?.sessionId;

  const {
    state,
    activeSessionId,
    streamStatus,
    streamingContent,
    activeSteps,
    sendMessage,
    stopStreaming,
    selectSession,
    startNewSession,
    approveHitlCard,
    dismissHitlCard,
    refresh,
  } = useChatSession({ initialSessionId });

  const [draftText, setDraftText] = useState('');
  const [drawerCitations, setDrawerCitations] = useState<readonly ChatCitationRow[]>([]);
  const [drawerOffline, setDrawerOffline] = useState(false);
  const [drawerVisible, setDrawerVisible] = useState(false);

  const isStreaming = streamStatus === 'streaming';

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return undefined;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (drawerVisible) {
        setDrawerVisible(false);
        return true;
      }
      if (isStreaming) {
        stopStreaming();
        return true;
      }
      return false;
    });
    return () => {
      subscription.remove();
    };
  }, [drawerVisible, isStreaming, stopStreaming]);

  const handleSend = useCallback(() => {
    const trimmed = draftText.trim();
    if (!trimmed || isStreaming) {
      return;
    }
    setDraftText('');
    void sendMessage(trimmed);
  }, [draftText, isStreaming, sendMessage]);

  const handleSelectSuggestion = useCallback(
    (suggestion: string) => {
      if (isStreaming) {
        return;
      }
      void sendMessage(suggestion);
    },
    [isStreaming, sendMessage],
  );

  const handleOpenCitations = useCallback(
    (citations: readonly ChatCitationRow[], isOffline: boolean) => {
      setDrawerCitations(citations);
      setDrawerOffline(isOffline);
      setDrawerVisible(true);
    },
    [],
  );

  const handleOpenMemory = useCallback(
    (memoryId: string) => {
      navigation.navigate('MemoryDetail', { memoryId });
    },
    [navigation],
  );

  const messageKeyExtractor = useCallback(
    (item: ChatMessageWithMeta) => item.message.id,
    [],
  );

  const renderMessageItem = useCallback(
    ({ item }: FlashListRenderItemInfo<ChatMessageWithMeta>) => {
      const isActiveStreamMsg =
        isStreaming && item.message.status === 'streaming';
      const displayContent = isActiveStreamMsg
        ? streamingContent
        : item.message.content;

      return (
        <ChatBubble
          id={item.message.id}
          role={item.message.role as 'user' | 'assistant'}
          content={displayContent}
          isStreaming={isActiveStreamMsg}
          isOfflineFallback={item.isOfflineFallback}
          citations={item.citations}
          errorMessage={item.message.errorMessage}
          onOpenCitations={(cits) =>
            handleOpenCitations(cits, item.isOfflineFallback)
          }
          testID={`chat-bubble-${item.message.id}`}
        />
      );
    },
    [handleOpenCitations, isStreaming, streamingContent],
  );

  const sessionKeyExtractor = useCallback((item: ChatSessionRow) => item.id, []);

  const renderSessionItem = useCallback(
    ({ item }: ListRenderItemInfo<ChatSessionRow>) => {
      const selected = item.id === activeSessionId;
      return (
        <Card
          elevated={selected}
          onPress={() => {
            void selectSession(item.id);
          }}
          testID={`chat-session-${item.id}`}
          accessibilityLabel={`Chat session: ${item.title}`}
          style={[
            { marginBottom: spacing.sm },
            selected ? { borderColor: colors.accent.violet } : undefined,
          ]}
        >
          <Text
            allowFontScaling
            numberOfLines={1}
            style={[typography.body, { color: colors.text.primary }]}
          >
            {item.title}
          </Text>
          <Text
            allowFontScaling
            numberOfLines={1}
            style={[
              typography.caption,
              typography.tabularNums,
              { color: colors.text.muted, marginTop: spacing.xs },
            ]}
          >
            {item.lastMessagePreview ?? formatRelativeTime(item.updatedAt)}
          </Text>
        </Card>
      );
    },
    [
      activeSessionId,
      colors.accent.violet,
      colors.text.muted,
      colors.text.primary,
      selectSession,
      spacing.sm,
      spacing.xs,
      typography.body,
      typography.caption,
      typography.tabularNums,
    ],
  );

  const sessionsListPane = useMemo(() => {
    if (state.status !== 'success') {
      return null;
    }
    return (
      <View
        testID="chat-sessions-pane"
        style={[
          styles.sessionsPane,
          {
            paddingTop: insets.top + spacing.lg,
            paddingHorizontal: spacing.md,
            backgroundColor: colors.bg.canvas,
          },
        ]}
      >
        <View style={styles.paneHeader}>
          <Text
            allowFontScaling
            accessibilityRole="header"
            style={[typography.title, { color: colors.text.primary }]}
          >
            Sessions
          </Text>
          <Button
            label="New"
            variant="secondary"
            onPress={() => {
              void startNewSession();
            }}
            testID="chat-new-session-btn"
          />
        </View>
        <FlatList
          data={state.data.sessions}
          keyExtractor={sessionKeyExtractor}
          renderItem={renderSessionItem}
          contentContainerStyle={{ paddingBottom: spacing.lg }}
        />
      </View>
    );
  }, [
    colors.bg.canvas,
    colors.text.primary,
    insets.top,
    renderSessionItem,
    sessionKeyExtractor,
    spacing.lg,
    spacing.md,
    startNewSession,
    state,
    typography.title,
  ]);

  const chatBody = (() => {
    if (state.status === 'loading' || state.status === 'idle') {
      return (
        <View testID="chat-loading" style={styles.stateContainer}>
          <Skeleton height={64} style={{ marginBottom: spacing.md }} />
          <Skeleton height={96} style={{ marginBottom: spacing.md }} />
          <Skeleton height={64} />
        </View>
      );
    }

    if (state.status === 'error') {
      return (
        <View testID="chat-error" style={styles.stateContainer}>
          <Text
            allowFontScaling
            style={[typography.title, { color: colors.status.error }]}
          >
            Unable to load chat
          </Text>
          <Text
            allowFontScaling
            style={[
              typography.body,
              { color: colors.text.secondary, marginTop: spacing.xs },
            ]}
          >
            {state.error.message}
          </Text>
          <Button
            label="Retry"
            onPress={() => {
              void refresh();
            }}
            testID="chat-retry-btn"
            style={{ marginTop: spacing.md }}
          />
        </View>
      );
    }

    if (state.status === 'empty') {
      return (
        <EmptyState
          title="Ask Recall AI"
          description="Query your local memories or connect aurx.ai in Settings."
          actionLabel="Open Settings"
          onAction={() => navigation.navigate('SettingsAuth')}
          testID="chat-empty"
        />
      );
    }

    const { messages, hitlCards, suggestedFollowUps } = state.data;

    return (
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}
      >
        <View style={styles.threadContainer}>
          {messages.length === 0 && !isStreaming ? (
            <View style={styles.emptyThread}>
              <EmptyState
                title="Ask Recall AI"
                description="Ask about your captured receipts, notes, reminders, or events."
                actionLabel="Open Settings"
                onAction={() => navigation.navigate('SettingsAuth')}
                testID="chat-empty"
              />
            </View>
          ) : (
            <FlashList
              data={messages}
              keyExtractor={messageKeyExtractor}
              renderItem={renderMessageItem}
              contentContainerStyle={{
                paddingTop: spacing.sm,
                paddingBottom: spacing.md,
              }}
            />
          )}
        </View>

        {hitlCards.length > 0 ? (
          <View style={{ marginBottom: spacing.sm }}>
            {hitlCards.map((item) => (
              <HitlApprovalCard
                key={item.card.approval_id}
                card={item.card}
                status={item.status}
                errorMessage={item.errorMessage}
                onApprove={(id, edited) => {
                  void approveHitlCard(id, edited);
                }}
                onDismiss={dismissHitlCard}
              />
            ))}
          </View>
        ) : null}

        <AgentStepTelemetry
          steps={activeSteps}
          isStreaming={isStreaming}
          testID="chat-agent-telemetry"
        />

        {suggestedFollowUps.length > 0 && !isStreaming ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[
              styles.suggestionsRow,
              { gap: spacing.sm, marginBottom: spacing.sm },
            ]}
          >
            {suggestedFollowUps.map((suggestion) => (
              <Chip
                key={suggestion}
                label={suggestion}
                onPress={() => handleSelectSuggestion(suggestion)}
                testID={`chat-suggestion-${suggestion}`}
              />
            ))}
          </ScrollView>
        ) : null}

        <View
          style={[
            styles.inputBar,
            {
              backgroundColor: colors.bg.elevated,
              borderColor: colors.border.hairline,
              borderRadius: radii.card,
              padding: spacing.sm,
              marginBottom: Math.max(insets.bottom, spacing.sm),
              gap: spacing.sm,
            },
          ]}
        >
          <TextInput
            value={draftText}
            onChangeText={setDraftText}
            placeholder="Ask your memories…"
            placeholderTextColor={colors.text.muted}
            multiline
            allowFontScaling
            accessibilityLabel="Chat message input"
            testID="chat-input"
            style={[
              typography.body,
              styles.input,
              {
                color: colors.text.primary,
                minHeight: touchTarget.min,
                paddingHorizontal: spacing.sm,
              },
            ]}
          />
          {isStreaming ? (
            <Button
              label="Stop"
              variant="danger"
              onPress={stopStreaming}
              testID="chat-stop-btn"
            />
          ) : (
            <Button
              label="Send"
              variant="primary"
              onPress={handleSend}
              disabled={draftText.trim().length === 0}
              testID="chat-send-btn"
            />
          )}
        </View>
      </KeyboardAvoidingView>
    );
  })();

  const mainChatPane = (
    <View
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
          style={[typography.display, { color: colors.text.primary }]}
        >
          AI Chat
        </Text>
        {!isExpanded ? (
          <Pressable
            onPress={() => {
              void startNewSession();
            }}
            accessibilityRole="button"
            accessibilityLabel="Start new chat session"
            testID="chat-new-session-compact-btn"
            style={[
              styles.newSessionPill,
              {
                minHeight: touchTarget.min,
                paddingHorizontal: spacing.md,
                borderRadius: radii.pill,
                backgroundColor: colors.bg.elevated,
                borderColor: colors.border.hairline,
              },
            ]}
          >
            <Text
              allowFontScaling
              style={[typography.caption, { color: colors.accent.violetSoft }]}
            >
              + New Chat
            </Text>
          </Pressable>
        ) : null}
      </View>

      {chatBody}

      <CitationDrawer
        visible={drawerVisible}
        citations={drawerCitations}
        isOfflineFallback={drawerOffline}
        onClose={() => setDrawerVisible(false)}
        onOpenMemory={handleOpenMemory}
        testID="chat-citation-drawer"
      />
    </View>
  );

  return (
    <View testID="chat-screen" style={[styles.flex, { backgroundColor: colors.bg.canvas }]}>
      {isExpanded && sessionsListPane ? (
        <ResponsivePane
          master={sessionsListPane}
          detail={mainChatPane}
          masterRatio={0.32}
          testID="chat-responsive-pane"
        />
      ) : (
        <ResponsivePane master={mainChatPane} testID="chat-responsive-pane" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  newSessionPill: {
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sessionsPane: {
    flex: 1,
  },
  paneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  stateContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  threadContainer: {
    flex: 1,
  },
  emptyThread: {
    flex: 1,
    justifyContent: 'center',
  },
  suggestionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderWidth: 1,
  },
  input: {
    flex: 1,
    maxHeight: 120,
  },
});
