import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export interface SyncState {
  readonly isOnline: boolean;
  readonly pendingCount: number;
  readonly deadLetterCount: number;
  readonly isSyncing: boolean;
  readonly lastSyncAt: number | null;
  readonly lastSyncError: string | null;
}

const initialState: SyncState = {
  isOnline: true,
  pendingCount: 0,
  deadLetterCount: 0,
  isSyncing: false,
  lastSyncAt: null,
  lastSyncError: null,
};

const syncSlice = createSlice({
  name: 'sync',
  initialState,
  reducers: {
    setOnlineStatus(state, action: PayloadAction<boolean>) {
      state.isOnline = action.payload;
    },
    setPendingCount(state, action: PayloadAction<number>) {
      state.pendingCount = Math.max(0, action.payload);
    },
    setDeadLetterCount(state, action: PayloadAction<number>) {
      state.deadLetterCount = Math.max(0, action.payload);
    },
    setSyncing(state, action: PayloadAction<boolean>) {
      state.isSyncing = action.payload;
    },
    recordSyncSuccess(state, action: PayloadAction<number>) {
      state.isSyncing = false;
      state.lastSyncAt = action.payload;
      state.lastSyncError = null;
    },
    recordSyncError(state, action: PayloadAction<string>) {
      state.isSyncing = false;
      state.lastSyncError = action.payload;
    },
    resetSync() {
      return initialState;
    },
  },
});

export const {
  setOnlineStatus,
  setPendingCount,
  setDeadLetterCount,
  setSyncing,
  recordSyncSuccess,
  recordSyncError,
  resetSync,
} = syncSlice.actions;

export const syncReducer = syncSlice.reducer;
