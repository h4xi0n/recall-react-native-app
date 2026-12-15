import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export type AiMode = 'aurx' | 'mock';
export type ConnectionStatus = 'disconnected' | 'checking' | 'connected' | 'error';

export interface AuthState {
  readonly mode: AiMode;
  readonly connectionStatus: ConnectionStatus;
  readonly baseUrl: string | null;
  readonly orgId: string | null;
  readonly projectId: string | null;
  readonly cloudSyncConsent: boolean;
  readonly lastError: string | null;
}

const initialState: AuthState = {
  mode: 'mock',
  connectionStatus: 'disconnected',
  baseUrl: null,
  orgId: null,
  projectId: null,
  cloudSyncConsent: false,
  lastError: null,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setAiMode(state, action: PayloadAction<AiMode>) {
      state.mode = action.payload;
      if (action.payload === 'mock') {
        state.connectionStatus = 'connected';
        state.lastError = null;
      }
    },
    setConnectionStatus(
      state,
      action: PayloadAction<{ status: ConnectionStatus; error?: string | null }>,
    ) {
      state.connectionStatus = action.payload.status;
      state.lastError = action.payload.error ?? null;
    },
    setScopeConfig(
      state,
      action: PayloadAction<{
        baseUrl?: string | null;
        orgId?: string | null;
        projectId?: string | null;
      }>,
    ) {
      if (action.payload.baseUrl !== undefined) {
        state.baseUrl = action.payload.baseUrl;
      }
      if (action.payload.orgId !== undefined) {
        state.orgId = action.payload.orgId;
      }
      if (action.payload.projectId !== undefined) {
        state.projectId = action.payload.projectId;
      }
    },
    setCloudSyncConsent(state, action: PayloadAction<boolean>) {
      state.cloudSyncConsent = action.payload;
    },
    resetAuth() {
      return initialState;
    },
  },
});

export const {
  setAiMode,
  setConnectionStatus,
  setScopeConfig,
  setCloudSyncConsent,
  resetAuth,
} = authSlice.actions;

export const authReducer = authSlice.reducer;
