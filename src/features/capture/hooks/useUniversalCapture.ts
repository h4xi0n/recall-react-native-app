import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as DocumentPicker from 'expo-document-picker';
import { useSQLiteContext } from 'expo-sqlite';
import type { CaptureKind } from '@db/repositories/captureRepository';
import { getOutboxCounts } from '@db/repositories/outboxRepository';
import { useAppDispatch, useAppSelector } from '@store/index';
import {
  resetCapture,
  setCaptureActivity,
  setCaptureError,
  setCaptureMode,
  setDraftText,
  setPendingMedia,
  type CaptureMode,
} from '@store/slices/captureSlice';
import { setPendingCount } from '@store/slices/syncSlice';
import {
  saveCaptureToLocalPipeline,
  type CaptureProcessingUiState,
  type SaveCaptureResult,
} from '../services/capturePipeline';

export interface PendingCaptureMedia {
  readonly uri: string;
  readonly mimeType: string;
  readonly fileName: string;
  readonly sizeBytes?: number;
}

export interface UseUniversalCaptureOptions {
  readonly initialMode?: CaptureMode;
  readonly sharedText?: string;
  readonly sharedMediaUri?: string;
  readonly sharedMimeType?: string;
  readonly sharedFileName?: string;
}

export interface UseUniversalCaptureResult {
  readonly activeMode: CaptureMode;
  readonly draftText: string;
  readonly isSharePrefill: boolean;
  readonly pendingMedia: PendingCaptureMedia | null;
  readonly isSaving: boolean;
  readonly isCapturingPhoto: boolean;
  readonly isRecording: boolean;
  readonly recordingDurationMs: number;
  readonly micPermissionGranted: boolean | null;
  readonly cameraPermissionGranted: boolean | null;
  readonly canAskCameraPermission: boolean;
  readonly errorMessage: string | null;
  readonly processingUiState: CaptureProcessingUiState | null;
  readonly savedResult: SaveCaptureResult | null;
  readonly isPreviewVisible: boolean;
  readonly cameraRef: React.RefObject<CameraView | null>;
  readonly canSave: boolean;
  readonly handleSelectMode: (mode: CaptureMode) => void;
  readonly handleChangeDraftText: (text: string) => void;
  readonly handleRequestCameraPermission: () => Promise<boolean>;
  readonly handleTakePhoto: () => Promise<void>;
  readonly handleStartRecording: () => Promise<void>;
  readonly handleStopRecording: () => Promise<void>;
  readonly handlePickDocument: () => Promise<void>;
  readonly handleClearPendingMedia: () => void;
  readonly handleSaveCapture: () => Promise<SaveCaptureResult | null>;
  readonly handleClosePreview: () => void;
  readonly handleReset: () => void;
}

function mapModeToCaptureKind(
  mode: CaptureMode,
  isSharePrefill: boolean,
): CaptureKind {
  if (isSharePrefill && (mode === 'note' || mode === 'file')) {
    return 'share_intent';
  }
  switch (mode) {
    case 'voice':
      return 'audio';
    case 'camera':
      return 'image';
    case 'file':
      return 'document';
    case 'note':
    default:
      return 'text';
  }
}

export function useUniversalCapture(
  options: UseUniversalCaptureOptions = {},
): UseUniversalCaptureResult {
  const sqlite = useSQLiteContext();
  const dispatch = useAppDispatch();

  const activeMode = useAppSelector((state) => state.capture.activeMode);
  const activityState = useAppSelector((state) => state.capture.activityState);
  const draftText = useAppSelector((state) => state.capture.draftText);
  const errorMessage = useAppSelector((state) => state.capture.lastError);
  const cloudSyncConsent = useAppSelector(
    (state) => state.auth.cloudSyncConsent,
  );

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 250);

  const [pendingMedia, setLocalPendingMedia] =
    useState<PendingCaptureMedia | null>(null);
  const [micPermissionGranted, setMicPermissionGranted] = useState<
    boolean | null
  >(null);
  const [savedResult, setSavedResult] = useState<SaveCaptureResult | null>(
    null,
  );
  const [isPreviewVisible, setIsPreviewVisible] = useState(false);
  const [isSharePrefill, setIsSharePrefill] = useState(
    Boolean(
      (options.sharedText && options.sharedText.trim().length > 0) ||
        options.sharedMediaUri,
    ),
  );

  useEffect(() => {
    if (options.initialMode) {
      dispatch(setCaptureMode(options.initialMode));
    }
    if (options.sharedText && options.sharedText.trim().length > 0) {
      dispatch(setDraftText(options.sharedText));
      setIsSharePrefill(true);
    }
    if (options.sharedMediaUri) {
      const mimeType = options.sharedMimeType ?? 'application/octet-stream';
      const fileName =
        options.sharedFileName ??
        options.sharedMediaUri.split('/').pop() ??
        `shared-${Date.now()}`;
      setLocalPendingMedia({
        uri: options.sharedMediaUri,
        mimeType,
        fileName,
      });
      dispatch(
        setPendingMedia({
          uri: options.sharedMediaUri,
          mimeType,
        }),
      );
      setIsSharePrefill(true);
    }
  }, [
    dispatch,
    options.initialMode,
    options.sharedFileName,
    options.sharedMediaUri,
    options.sharedMimeType,
    options.sharedText,
  ]);

  useEffect(() => {
    return () => {
      if (recorder.isRecording) {
        void recorder.stop().catch(() => undefined);
      }
    };
  }, [recorder]);

  const handleSelectMode = useCallback(
    (mode: CaptureMode) => {
      if (recorderState.isRecording) {
        dispatch(
          setCaptureError(
            'Stop the active voice recording before switching capture modes.',
          ),
        );
        return;
      }
      dispatch(setCaptureMode(mode));
    },
    [dispatch, recorderState.isRecording],
  );

  const handleChangeDraftText = useCallback(
    (text: string) => {
      dispatch(setDraftText(text));
      if (errorMessage) {
        dispatch(setCaptureError(null));
      }
    },
    [dispatch, errorMessage],
  );

  const handleRequestCameraPermission = useCallback(async (): Promise<boolean> => {
    try {
      const response = await requestCameraPermission();
      if (!response.granted) {
        dispatch(
          setCaptureError(
            'Camera permission was denied. Enable it in Android Settings to capture receipts or photos.',
          ),
        );
        return false;
      }
      dispatch(setCaptureError(null));
      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to request camera permission.';
      dispatch(setCaptureError(message));
      return false;
    }
  }, [dispatch, requestCameraPermission]);

  const handleTakePhoto = useCallback(async (): Promise<void> => {
    if (!cameraRef.current) {
      dispatch(setCaptureError('Camera preview is not ready yet.'));
      return;
    }

    dispatch(setCaptureError(null));
    dispatch(setCaptureActivity('capturing'));

    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.85,
      });
      if (!photo?.uri) {
        dispatch(setCaptureError('Camera did not return an image URI.'));
        return;
      }

      const fileName = `photo-${Date.now()}.jpg`;
      setLocalPendingMedia({
        uri: photo.uri,
        mimeType: 'image/jpeg',
        fileName,
      });
      dispatch(
        setPendingMedia({
          uri: photo.uri,
          mimeType: 'image/jpeg',
        }),
      );
      dispatch(setCaptureActivity('idle'));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to capture photo.';
      dispatch(setCaptureError(message));
    }
  }, [dispatch]);

  const handleStartRecording = useCallback(async (): Promise<void> => {
    dispatch(setCaptureError(null));
    try {
      const permission = await requestRecordingPermissionsAsync();
      setMicPermissionGranted(permission.granted);
      if (!permission.granted) {
        dispatch(
          setCaptureError(
            'Microphone permission was denied. Enable it in Android Settings to record voice memos.',
          ),
        );
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      await recorder.prepareToRecordAsync();
      recorder.record();
      dispatch(setCaptureActivity('recording'));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to start voice recording.';
      dispatch(setCaptureError(message));
    }
  }, [dispatch, recorder]);

  const handleStopRecording = useCallback(async (): Promise<void> => {
    try {
      await recorder.stop();
      const recordedUri = recorder.uri;
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => undefined);

      if (!recordedUri) {
        dispatch(setCaptureError('Recording stopped without a saved audio file.'));
        return;
      }

      const fileName = `voice-${Date.now()}.m4a`;
      setLocalPendingMedia({
        uri: recordedUri,
        mimeType: 'audio/m4a',
        fileName,
      });
      dispatch(
        setPendingMedia({
          uri: recordedUri,
          mimeType: 'audio/m4a',
        }),
      );
      dispatch(setCaptureActivity('idle'));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to stop voice recording.';
      dispatch(setCaptureError(message));
    }
  }, [dispatch, recorder]);

  const handlePickDocument = useCallback(async (): Promise<void> => {
    dispatch(setCaptureError(null));
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'text/plain', 'text/markdown', 'image/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      if (!asset?.uri) {
        dispatch(setCaptureError('Selected document did not provide a readable file URI.'));
        return;
      }

      const mimeType = asset.mimeType ?? 'application/octet-stream';
      const fileName = asset.name || `document-${Date.now()}`;

      setLocalPendingMedia({
        uri: asset.uri,
        mimeType,
        fileName,
        sizeBytes: asset.size,
      });
      dispatch(
        setPendingMedia({
          uri: asset.uri,
          mimeType,
        }),
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to pick document.';
      dispatch(setCaptureError(message));
    }
  }, [dispatch]);

  const handleClearPendingMedia = useCallback(() => {
    setLocalPendingMedia(null);
    dispatch(setPendingMedia({ uri: null, mimeType: null }));
    dispatch(setCaptureError(null));
  }, [dispatch]);

  const handleSaveCapture = useCallback(async (): Promise<SaveCaptureResult | null> => {
    if (recorderState.isRecording) {
      dispatch(
        setCaptureError('Stop recording before saving this voice memo.'),
      );
      return null;
    }

    const trimmedText = draftText.trim();
    if (!trimmedText && !pendingMedia) {
      dispatch(
        setCaptureError('Add a note or capture media before saving.'),
      );
      return null;
    }

    dispatch(setCaptureError(null));
    dispatch(setCaptureActivity('saving'));

    try {
      const kind = mapModeToCaptureKind(activeMode, isSharePrefill);
      const result = await saveCaptureToLocalPipeline(sqlite, {
        kind,
        rawText: trimmedText || null,
        sourceUri: pendingMedia?.uri ?? null,
        mimeType: pendingMedia?.mimeType ?? null,
        originalFileName: pendingMedia?.fileName ?? null,
        cloudSyncConsent,
      });

      const counts = await getOutboxCounts(sqlite);
      dispatch(setPendingCount(counts.actionableCount));
      dispatch(setCaptureActivity('idle'));
      setSavedResult(result);
      setIsPreviewVisible(true);
      return result;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to save capture locally.';
      dispatch(setCaptureError(message));
      return null;
    }
  }, [
    activeMode,
    cloudSyncConsent,
    dispatch,
    draftText,
    isSharePrefill,
    pendingMedia,
    recorderState.isRecording,
    sqlite,
  ]);

  const handleReset = useCallback(() => {
    setLocalPendingMedia(null);
    setSavedResult(null);
    setIsPreviewVisible(false);
    setIsSharePrefill(false);
    dispatch(resetCapture());
  }, [dispatch]);

  const handleClosePreview = useCallback(() => {
    setIsPreviewVisible(false);
    handleReset();
  }, [handleReset]);

  const canSave =
    activityState !== 'saving' &&
    !recorderState.isRecording &&
    (draftText.trim().length > 0 || pendingMedia !== null);

  return {
    activeMode,
    draftText,
    isSharePrefill,
    pendingMedia,
    isSaving: activityState === 'saving',
    isCapturingPhoto: activityState === 'capturing',
    isRecording: recorderState.isRecording,
    recordingDurationMs: recorderState.durationMillis,
    micPermissionGranted,
    cameraPermissionGranted: cameraPermission ? cameraPermission.granted : null,
    canAskCameraPermission: cameraPermission ? cameraPermission.canAskAgain : true,
    errorMessage,
    processingUiState: savedResult?.uiStatus ?? null,
    savedResult,
    isPreviewVisible,
    cameraRef,
    canSave,
    handleSelectMode,
    handleChangeDraftText,
    handleRequestCameraPermission,
    handleTakePhoto,
    handleStartRecording,
    handleStopRecording,
    handlePickDocument,
    handleClearPendingMedia,
    handleSaveCapture,
    handleClosePreview,
    handleReset,
  };
}
