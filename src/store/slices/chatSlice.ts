import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export type StreamStatus = 'idle' | 'streaming' | 'complete' | 'error';

export interface AgentStepPreview {
  readonly id: string;
  readonly stepType: 'retrieval' | 'tool' | 'synthesis';
  readonly label: string;
}

export interface ChatState {
  readonly activeSessionId: string | null;
  readonly activeMessageId: string | null;
  readonly streamStatus: StreamStatus;
  readonly streamingContent: string;
  readonly activeSteps: readonly AgentStepPreview[];
  readonly retrievalEmpty: boolean;
  readonly streamError: string | null;
}

const initialState: ChatState = {
  activeSessionId: null,
  activeMessageId: null,
  streamStatus: 'idle',
  streamingContent: '',
  activeSteps: [],
  retrievalEmpty: false,
  streamError: null,
};

const chatSlice = createSlice({
  name: 'chat',
  initialState,
  reducers: {
    setActiveSession(state, action: PayloadAction<string | null>) {
      state.activeSessionId = action.payload;
    },
    startStreaming(
      state,
      action: PayloadAction<{ sessionId: string; messageId: string }>,
    ) {
      state.activeSessionId = action.payload.sessionId;
      state.activeMessageId = action.payload.messageId;
      state.streamStatus = 'streaming';
      state.streamingContent = '';
      state.activeSteps = [];
      state.retrievalEmpty = false;
      state.streamError = null;
    },
    appendTokenDelta(state, action: PayloadAction<string>) {
      state.streamingContent += action.payload;
    },
    addAgentStep(state, action: PayloadAction<AgentStepPreview>) {
      state.activeSteps.push(action.payload);
    },
    markRetrievalEmpty(state) {
      state.retrievalEmpty = true;
    },
    completeStreaming(state) {
      state.streamStatus = 'complete';
    },
    failStreaming(state, action: PayloadAction<string>) {
      state.streamStatus = 'error';
      state.streamError = action.payload;
    },
    resetStreamBuffer(state) {
      state.activeMessageId = null;
      state.streamStatus = 'idle';
      state.streamingContent = '';
      state.activeSteps = [];
      state.retrievalEmpty = false;
      state.streamError = null;
    },
  },
});

export const {
  setActiveSession,
  startStreaming,
  appendTokenDelta,
  addAgentStep,
  markRetrievalEmpty,
  completeStreaming,
  failStreaming,
  resetStreamBuffer,
} = chatSlice.actions;

export const chatReducer = chatSlice.reducer;
