import React from 'react';
import {
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@core/theme/ThemeContext';
import { Button, Card, Chip } from '@core/ui';
import type {
  CaptureProcessingUiState,
  SaveCaptureResult,
} from '../services/capturePipeline';

export interface CapturePreviewModalProps {
  readonly visible: boolean;
  readonly result: SaveCaptureResult | null;
  readonly onDone: () => void;
  readonly onViewMemory?: (memoryId: string) => void;
}

const ALL_STATES: readonly CaptureProcessingUiState[] = [
  'Captured',
  'Processing',
  'Organized',
  'Action required',
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function CapturePreviewModal({
  visible,
  result,
  onDone,
  onViewMemory,
}: CapturePreviewModalProps): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();

  if (!result) {
    return <Modal visible={false} transparent animationType="fade" />;
  }

  const { capture, memory, outboxItems, persistedMedia, uiStatus } = result;
  const isImage = capture.mimeType?.startsWith('image/') && capture.localFileUri;
  const hasCloudUploadQueued = outboxItems.some(
    (item) => item.operationType === 'upload_aurx_doc',
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onDone}
    >
      <View
        testID="capture-preview-modal"
        style={[
          styles.container,
          {
            backgroundColor: colors.bg.canvas,
            paddingTop: insets.top + spacing.lg,
            paddingBottom: insets.bottom + spacing.lg,
            paddingHorizontal: spacing.lg,
          },
        ]}
      >
        <View style={styles.header}>
          <Text
            allowFontScaling
            accessibilityRole="header"
            style={[typography.title, { color: colors.text.primary }]}
          >
            Capture Saved
          </Text>
          <Chip
            label={uiStatus}
            selected
            testID="capture-preview-status-chip"
            accessibilityLabel={`Processing state: ${uiStatus}`}
          />
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={{ gap: spacing.md, paddingBottom: spacing.xl }}
        >
          <Card>
            <Text
              allowFontScaling
              style={[typography.caption, { color: colors.text.muted }]}
            >
              PIPELINE STATUS
            </Text>
            <View style={[styles.stateRow, { gap: spacing.xs, marginTop: spacing.sm }]}>
              {ALL_STATES.map((stateLabel) => (
                <Chip
                  key={stateLabel}
                  label={stateLabel}
                  selected={stateLabel === uiStatus}
                  testID={`capture-state-${stateLabel.toLowerCase().replace(/\s+/g, '-')}`}
                />
              ))}
            </View>
          </Card>

          <Card>
            <Text
              allowFontScaling
              style={[typography.caption, { color: colors.text.muted }]}
            >
              MEMORY ENTRY
            </Text>
            <Text
              allowFontScaling
              style={[
                typography.title,
                { color: colors.text.primary, marginTop: spacing.xs },
              ]}
            >
              {memory.title}
            </Text>
            <Text
              allowFontScaling
              style={[
                typography.body,
                { color: colors.text.secondary, marginTop: spacing.xs },
              ]}
            >
              {memory.summary}
            </Text>
            <Text
              allowFontScaling
              style={[
                typography.caption,
                { color: colors.text.muted, marginTop: spacing.sm },
              ]}
            >
              Source: {memory.sourceLabel ?? capture.kind} • Indexed offline (FTS5)
            </Text>
          </Card>

          {isImage && capture.localFileUri ? (
            <Card>
              <Image
                source={{ uri: capture.localFileUri }}
                style={[styles.previewImage, { borderRadius: radii.sm }]}
                resizeMode="cover"
                accessibilityLabel="Captured image preview"
              />
            </Card>
          ) : null}

          {persistedMedia ? (
            <Card>
              <Text
                allowFontScaling
                style={[typography.caption, { color: colors.text.muted }]}
              >
                MANAGED MEDIA STORE
              </Text>
              <Text
                allowFontScaling
                style={[
                  typography.body,
                  { color: colors.text.primary, marginTop: spacing.xs },
                ]}
              >
                {persistedMedia.fileName}
              </Text>
              <Text
                allowFontScaling
                style={[
                  typography.mono,
                  { color: colors.text.secondary, marginTop: spacing.xs },
                ]}
              >
                {persistedMedia.mimeType} • {formatBytes(persistedMedia.sizeBytes)}
              </Text>
              <Text
                allowFontScaling
                style={[
                  typography.mono,
                  { color: colors.text.muted, marginTop: spacing.xs },
                ]}
              >
                SHA-256: {persistedMedia.sha256Checksum.slice(0, 16)}…
                {persistedMedia.deduplicated ? ' (deduplicated)' : ''}
              </Text>
            </Card>
          ) : null}

          <Card>
            <Text
              allowFontScaling
              style={[typography.caption, { color: colors.text.muted }]}
            >
              SYNC OUTBOX
            </Text>
            <Text
              allowFontScaling
              style={[
                typography.body,
                { color: colors.text.secondary, marginTop: spacing.xs },
              ]}
            >
              • Local extraction queued (`extract_capture`)
            </Text>
            <Text
              allowFontScaling
              style={[
                typography.body,
                { color: colors.text.secondary, marginTop: spacing.xs },
              ]}
            >
              {hasCloudUploadQueued
                ? '• Cloud document upload queued (`upload_aurx_doc`)'
                : '• Cloud upload skipped (local-only privacy mode)'}
            </Text>
          </Card>
        </ScrollView>

        <View style={[styles.footer, { gap: spacing.sm }]}>
          {onViewMemory ? (
            <Button
              label="View Memory"
              variant="secondary"
              onPress={() => onViewMemory(memory.id)}
              testID="capture-preview-view-memory"
              style={styles.footerButton}
            />
          ) : null}
          <Button
            label="Done"
            variant="primary"
            onPress={onDone}
            testID="capture-preview-done"
            style={styles.footerButton}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  scroll: {
    flex: 1,
  },
  stateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  previewImage: {
    width: '100%',
    height: 200,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  footerButton: {
    flex: 1,
  },
});
