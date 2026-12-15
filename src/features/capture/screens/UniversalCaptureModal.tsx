import React, { useCallback, useEffect } from 'react';
import {
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CameraView } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackScreenProps } from '@app/navigation/types';
import { useTheme } from '@core/theme/ThemeContext';
import { Button, Card, Chip } from '@core/ui';
import type { CaptureMode } from '@store/slices/captureSlice';
import { CapturePreviewModal } from '../components/CapturePreviewModal';
import { useUniversalCapture } from '../hooks/useUniversalCapture';
import type { CaptureProcessingUiState } from '../services/capturePipeline';

const MODE_OPTIONS: ReadonlyArray<{ readonly mode: CaptureMode; readonly label: string }> = [
  { mode: 'note', label: 'Note' },
  { mode: 'voice', label: 'Voice' },
  { mode: 'camera', label: 'Camera' },
  { mode: 'file', label: 'File' },
];

const PROCESSING_STATES: readonly CaptureProcessingUiState[] = [
  'Captured',
  'Processing',
  'Organized',
  'Action required',
];

function formatDurationMs(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function UniversalCaptureModal({
  navigation,
  route,
}: RootStackScreenProps<'UniversalCaptureModal'>): React.JSX.Element {
  const { colors, radii, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();

  const capture = useUniversalCapture({
    initialMode: route.params?.initialMode,
    sharedText: route.params?.sharedText,
    sharedMediaUri: route.params?.sharedMediaUri,
    sharedMimeType: route.params?.sharedMimeType,
    sharedFileName: route.params?.sharedFileName,
  });

  const activeUiStatus: CaptureProcessingUiState | null = capture.isSaving
    ? 'Processing'
    : capture.errorMessage
      ? 'Action required'
      : capture.processingUiState;

  const handleClose = useCallback(() => {
    capture.handleReset();
    navigation.goBack();
  }, [capture, navigation]);

  const handlePreviewDone = useCallback(() => {
    capture.handleClosePreview();
    navigation.goBack();
  }, [capture, navigation]);

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return undefined;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (capture.isPreviewVisible) {
        handlePreviewDone();
        return true;
      }
      if (capture.isSaving) {
        return true;
      }
      handleClose();
      return true;
    });
    return () => {
      subscription.remove();
    };
  }, [capture.isPreviewVisible, capture.isSaving, handleClose, handlePreviewDone]);

  const handleViewMemory = (memoryId: string) => {
    capture.handleClosePreview();
    navigation.replace('MemoryDetail', { memoryId });
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg.canvas }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        testID="universal-capture-modal"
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
            Universal Capture
          </Text>
          <Button
            label="Close"
            variant="ghost"
            onPress={handleClose}
            testID="capture-close-button"
          />
        </View>

        <View style={[styles.modeRow, { marginTop: spacing.md, gap: spacing.sm }]}>
          {MODE_OPTIONS.map(({ mode, label }) => (
            <Chip
              key={mode}
              label={label}
              selected={capture.activeMode === mode}
              onPress={() => capture.handleSelectMode(mode)}
              testID={`capture-mode-${mode}`}
              accessibilityLabel={`Capture mode: ${label}`}
            />
          ))}
        </View>

        {activeUiStatus ? (
          <View
            testID="capture-processing-states"
            style={[styles.statusStrip, { marginTop: spacing.md, gap: spacing.xs }]}
          >
            {PROCESSING_STATES.map((statusLabel) => (
              <Chip
                key={statusLabel}
                label={statusLabel}
                selected={statusLabel === activeUiStatus}
                testID={`capture-pill-${statusLabel.toLowerCase().replace(/\s+/g, '-')}`}
              />
            ))}
          </View>
        ) : null}

        {capture.errorMessage ? (
          <Card
            style={{
              marginTop: spacing.md,
              borderColor: colors.status.error,
              backgroundColor: colors.bg.elevated,
            }}
          >
            <Text
              allowFontScaling
              accessibilityLiveRegion="polite"
              testID="capture-error-banner"
              style={[typography.body, { color: colors.status.error }]}
            >
              {capture.errorMessage}
            </Text>
          </Card>
        ) : null}

        <ScrollView
          style={[styles.bodyScroll, { marginTop: spacing.md }]}
          contentContainerStyle={{ gap: spacing.md, paddingBottom: spacing.lg }}
          keyboardShouldPersistTaps="handled"
        >
          {capture.isSharePrefill ? (
            <Chip
              label="Prefilled from Share Intent"
              selected
              testID="capture-share-prefill-badge"
            />
          ) : null}

          {capture.activeMode === 'voice' ? (
            <Card>
              <View style={styles.voiceHeader}>
                <Text
                  allowFontScaling
                  style={[typography.title, { color: colors.text.primary }]}
                >
                  Voice Memo
                </Text>
                {capture.isRecording ? (
                  <View
                    testID="active-recording-indicator"
                    accessibilityLiveRegion="polite"
                    style={[
                      styles.recordingBadge,
                      {
                        backgroundColor: 'rgba(239, 68, 68, 0.16)',
                        borderColor: colors.status.error,
                        borderRadius: radii.pill,
                        paddingHorizontal: spacing.md,
                        paddingVertical: spacing.xs,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.recordingDot,
                        { backgroundColor: colors.status.error },
                      ]}
                    />
                    <Text
                      allowFontScaling
                      style={[
                        typography.mono,
                        { color: colors.status.error, fontVariant: ['tabular-nums'] },
                      ]}
                    >
                      REC {formatDurationMs(capture.recordingDurationMs)}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={{ marginTop: spacing.md }}>
                {capture.isRecording ? (
                  <Button
                    label="Stop Recording"
                    variant="danger"
                    onPress={() => {
                      void capture.handleStopRecording();
                    }}
                    testID="capture-stop-recording-button"
                  />
                ) : (
                  <Button
                    label={
                      capture.pendingMedia
                        ? 'Re-record Voice Memo'
                        : 'Start Voice Recording'
                    }
                    variant="secondary"
                    onPress={() => {
                      void capture.handleStartRecording();
                    }}
                    testID="capture-start-recording-button"
                  />
                )}
              </View>
            </Card>
          ) : null}

          {capture.activeMode === 'camera' ? (
            <Card>
              <Text
                allowFontScaling
                style={[typography.title, { color: colors.text.primary }]}
              >
                Camera & Receipt Scanner
              </Text>
              {!capture.cameraPermissionGranted ? (
                <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
                  <Text
                    allowFontScaling
                    style={[typography.body, { color: colors.text.secondary }]}
                  >
                    Camera access is needed to capture receipts, whiteboards, or documents.
                  </Text>
                  <Button
                    label="Grant Camera Access"
                    variant="secondary"
                    onPress={() => {
                      void capture.handleRequestCameraPermission();
                    }}
                    testID="capture-camera-permission-button"
                  />
                </View>
              ) : capture.pendingMedia ? (
                <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
                  <Image
                    source={{ uri: capture.pendingMedia.uri }}
                    style={[styles.cameraPreview, { borderRadius: radii.sm }]}
                    resizeMode="cover"
                    accessibilityLabel="Captured receipt preview"
                  />
                  <Button
                    label="Retake Photo"
                    variant="secondary"
                    onPress={capture.handleClearPendingMedia}
                    testID="capture-retake-photo-button"
                  />
                </View>
              ) : (
                <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
                  <CameraView
                    ref={capture.cameraRef}
                    style={[styles.cameraPreview, { borderRadius: radii.sm }]}
                    facing="back"
                  />
                  <Button
                    label="Capture Photo"
                    variant="secondary"
                    loading={capture.isCapturingPhoto}
                    onPress={() => {
                      void capture.handleTakePhoto();
                    }}
                    testID="capture-take-photo-button"
                  />
                </View>
              )}
            </Card>
          ) : null}

          {capture.activeMode === 'file' ? (
            <Card>
              <Text
                allowFontScaling
                style={[typography.title, { color: colors.text.primary }]}
              >
                Document & File Import
              </Text>
              <Text
                allowFontScaling
                style={[
                  typography.body,
                  { color: colors.text.secondary, marginTop: spacing.xs },
                ]}
              >
                Import PDFs, text notes, or receipt images into your local encrypted media store.
              </Text>
              <View style={{ marginTop: spacing.md }}>
                <Button
                  label={
                    capture.pendingMedia ? 'Choose Another File' : 'Pick File / PDF'
                  }
                  variant="secondary"
                  onPress={() => {
                    void capture.handlePickDocument();
                  }}
                  testID="capture-pick-file-button"
                />
              </View>
            </Card>
          ) : null}

          {capture.pendingMedia && capture.activeMode !== 'camera' ? (
            <Card>
              <View style={styles.pendingHeader}>
                <View style={{ flex: 1 }}>
                  <Text
                    allowFontScaling
                    style={[typography.caption, { color: colors.text.muted }]}
                  >
                    ATTACHED MEDIA
                  </Text>
                  <Text
                    allowFontScaling
                    style={[
                      typography.body,
                      { color: colors.text.primary, marginTop: spacing.xs },
                    ]}
                    numberOfLines={1}
                  >
                    {capture.pendingMedia.fileName}
                  </Text>
                  <Text
                    allowFontScaling
                    style={[typography.mono, { color: colors.text.secondary }]}
                  >
                    {capture.pendingMedia.mimeType}
                  </Text>
                </View>
                <Button
                  label="Remove"
                  variant="ghost"
                  onPress={capture.handleClearPendingMedia}
                  testID="capture-clear-media-button"
                />
              </View>
            </Card>
          ) : null}

          <Card>
            <Text
              allowFontScaling
              style={[typography.caption, { color: colors.text.muted }]}
            >
              {capture.activeMode === 'note' ? 'NOTE CONTENT' : 'OPTIONAL CONTEXT / CAPTION'}
            </Text>
            <TextInput
              testID="capture-note-input"
              allowFontScaling
              multiline
              value={capture.draftText}
              onChangeText={capture.handleChangeDraftText}
              placeholder={
                capture.activeMode === 'note'
                  ? 'Write a thought, reminder, expense, or paste text...'
                  : 'Add optional context for this capture...'
              }
              placeholderTextColor={colors.text.muted}
              textAlignVertical="top"
              accessibilityLabel="Capture text input"
              style={[
                typography.body,
                styles.noteInput,
                {
                  color: colors.text.primary,
                  backgroundColor: colors.bg.subtle,
                  borderColor: colors.border.hairline,
                  borderRadius: radii.sm,
                  padding: spacing.md,
                  marginTop: spacing.sm,
                },
              ]}
            />
          </Card>
        </ScrollView>

        <Button
          label={capture.isSaving ? 'Saving Locally...' : 'Save Capture'}
          variant="primary"
          disabled={!capture.canSave}
          loading={capture.isSaving}
          onPress={() => {
            void capture.handleSaveCapture();
          }}
          testID="capture-save-button"
        />

        <CapturePreviewModal
          visible={capture.isPreviewVisible}
          result={capture.savedResult}
          onDone={handlePreviewDone}
          onViewMemory={handleViewMemory}
        />
      </View>
    </KeyboardAvoidingView>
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
  },
  modeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  statusStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  bodyScroll: {
    flex: 1,
  },
  voiceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  recordingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    gap: 6,
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  cameraPreview: {
    width: '100%',
    height: 220,
    overflow: 'hidden',
  },
  pendingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  noteInput: {
    minHeight: 130,
    borderWidth: 1,
  },
});
