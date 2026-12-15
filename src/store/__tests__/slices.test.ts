import { createAppStore } from '@store/index';
import {
  resetAuth,
  setAiMode,
  setCloudSyncConsent,
  setConnectionStatus,
  setScopeConfig,
} from '@store/slices/authSlice';
import {
  closeCaptureModal,
  openCaptureModal,
  resetCapture,
  setCaptureMode,
  setDraftText,
  setPendingMedia,
} from '@store/slices/captureSlice';
import {
  addAgentStep,
  appendTokenDelta,
  completeStreaming,
  failStreaming,
  markRetrievalEmpty,
  resetStreamBuffer,
  startStreaming,
} from '@store/slices/chatSlice';
import {
  recordSyncError,
  recordSyncSuccess,
  setDeadLetterCount,
  setOnlineStatus,
  setPendingCount,
  setSyncing,
} from '@store/slices/syncSlice';

describe('Redux store slices', () => {
  it('chatSlice accumulates token deltas and resets on resetStreamBuffer', () => {
    const store = createAppStore();

    store.dispatch(startStreaming({ sessionId: 'sess-1', messageId: 'msg-1' }));
    expect(store.getState().chat.streamStatus).toBe('streaming');
    expect(store.getState().chat.streamingContent).toBe('');

    store.dispatch(
      addAgentStep({ id: 'step-1', stepType: 'retrieval', label: 'Searching memories' }),
    );
    store.dispatch(appendTokenDelta('Hello '));
    store.dispatch(appendTokenDelta('Recall'));
    expect(store.getState().chat.streamingContent).toBe('Hello Recall');
    expect(store.getState().chat.activeSteps).toHaveLength(1);

    store.dispatch(completeStreaming());
    expect(store.getState().chat.streamStatus).toBe('complete');

    store.dispatch(resetStreamBuffer());
    expect(store.getState().chat.streamStatus).toBe('idle');
    expect(store.getState().chat.streamingContent).toBe('');
    expect(store.getState().chat.activeSteps).toHaveLength(0);
  });

  it('chatSlice preserves partial tokens on failStreaming and records retrievalEmpty', () => {
    const store = createAppStore();

    store.dispatch(startStreaming({ sessionId: 'sess-2', messageId: 'msg-2' }));
    store.dispatch(appendTokenDelta('Partial answer'));
    store.dispatch(markRetrievalEmpty());
    store.dispatch(failStreaming('UPSTREAM_502'));

    const { chat } = store.getState();
    expect(chat.streamStatus).toBe('error');
    expect(chat.streamError).toBe('UPSTREAM_502');
    expect(chat.streamingContent).toBe('Partial answer');
    expect(chat.retrievalEmpty).toBe(true);
  });

  it('authSlice switches between mock and aurx modes and tracks consent', () => {
    const store = createAppStore();

    expect(store.getState().auth.mode).toBe('mock');
    expect(store.getState().auth.cloudSyncConsent).toBe(false);

    store.dispatch(setAiMode('aurx'));
    store.dispatch(setScopeConfig({ baseUrl: 'https://api.aurx.ai', orgId: 'org-1', projectId: 'proj-1' }));
    store.dispatch(setConnectionStatus({ status: 'connected' }));
    store.dispatch(setCloudSyncConsent(true));

    expect(store.getState().auth.mode).toBe('aurx');
    expect(store.getState().auth.baseUrl).toBe('https://api.aurx.ai');
    expect(store.getState().auth.connectionStatus).toBe('connected');
    expect(store.getState().auth.cloudSyncConsent).toBe(true);

    store.dispatch(resetAuth());
    expect(store.getState().auth.mode).toBe('mock');
    expect(store.getState().auth.cloudSyncConsent).toBe(false);
  });

  it('captureSlice manages modal state, mode, draft, and media URI', () => {
    const store = createAppStore();

    store.dispatch(openCaptureModal('camera'));
    expect(store.getState().capture.isModalOpen).toBe(true);
    expect(store.getState().capture.activeMode).toBe('camera');

    store.dispatch(setCaptureMode('note'));
    store.dispatch(setDraftText('Buy coffee beans'));
    store.dispatch(setPendingMedia({ uri: 'file:///receipt.jpg', mimeType: 'image/jpeg' }));
    expect(store.getState().capture.draftText).toBe('Buy coffee beans');
    expect(store.getState().capture.pendingMediaUri).toBe('file:///receipt.jpg');

    store.dispatch(closeCaptureModal());
    expect(store.getState().capture.isModalOpen).toBe(false);

    store.dispatch(resetCapture());
    expect(store.getState().capture.draftText).toBe('');
    expect(store.getState().capture.pendingMediaUri).toBeNull();
  });

  it('syncSlice tracks online status, pending count, and sync outcomes', () => {
    const store = createAppStore();

    store.dispatch(setOnlineStatus(false));
    store.dispatch(setPendingCount(-5));
    expect(store.getState().sync.isOnline).toBe(false);
    expect(store.getState().sync.pendingCount).toBe(0);

    store.dispatch(setOnlineStatus(true));
    store.dispatch(setPendingCount(3));
    store.dispatch(setDeadLetterCount(1));
    store.dispatch(setSyncing(true));
    expect(store.getState().sync.isSyncing).toBe(true);

    store.dispatch(recordSyncSuccess(1700000000000));
    expect(store.getState().sync.isSyncing).toBe(false);
    expect(store.getState().sync.lastSyncAt).toBe(1700000000000);
    expect(store.getState().sync.lastSyncError).toBeNull();

    store.dispatch(recordSyncError('Network timeout'));
    expect(store.getState().sync.lastSyncError).toBe('Network timeout');
  });
});
