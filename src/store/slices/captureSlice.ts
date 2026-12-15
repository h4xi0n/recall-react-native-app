import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export type CaptureMode = 'note' | 'voice' | 'camera' | 'file';
export type CaptureActivityState = 'idle' | 'recording' | 'capturing' | 'saving';

export interface CaptureState {
  readonly isModalOpen: boolean;
  readonly activeMode: CaptureMode;
  readonly activityState: CaptureActivityState;
  readonly draftText: string;
  readonly pendingMediaUri: string | null;
  readonly pendingMimeType: string | null;
  readonly lastError: string | null;
}

const initialState: CaptureState = {
  isModalOpen: false,
  activeMode: 'note',
  activityState: 'idle',
  draftText: '',
  pendingMediaUri: null,
  pendingMimeType: null,
  lastError: null,
};

const captureSlice = createSlice({
  name: 'capture',
  initialState,
  reducers: {
    openCaptureModal(state, action: PayloadAction<CaptureMode | undefined>) {
      state.isModalOpen = true;
      if (action.payload) {
        state.activeMode = action.payload;
      }
      state.lastError = null;
    },
    closeCaptureModal(state) {
      state.isModalOpen = false;
      state.activityState = 'idle';
    },
    setCaptureMode(state, action: PayloadAction<CaptureMode>) {
      state.activeMode = action.payload;
      state.lastError = null;
    },
    setCaptureActivity(state, action: PayloadAction<CaptureActivityState>) {
      state.activityState = action.payload;
    },
    setDraftText(state, action: PayloadAction<string>) {
      state.draftText = action.payload;
    },
    setPendingMedia(
      state,
      action: PayloadAction<{ uri: string | null; mimeType: string | null }>,
    ) {
      state.pendingMediaUri = action.payload.uri;
      state.pendingMimeType = action.payload.mimeType;
    },
    setCaptureError(state, action: PayloadAction<string | null>) {
      state.lastError = action.payload;
      state.activityState = 'idle';
    },
    resetCapture() {
      return initialState;
    },
  },
});

export const {
  openCaptureModal,
  closeCaptureModal,
  setCaptureMode,
  setCaptureActivity,
  setDraftText,
  setPendingMedia,
  setCaptureError,
  resetCapture,
} = captureSlice.actions;

export const captureReducer = captureSlice.reducer;
