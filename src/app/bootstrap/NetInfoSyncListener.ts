import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { AppState, type AppStateStatus } from 'react-native';
import type { OutboxProcessor } from '@services/sync/outboxProcessor';
import type { AppDispatch } from '@store/index';
import { setOnlineStatus } from '@store/slices/syncSlice';

export interface NetInfoSyncListenerConfig {
  readonly processor: OutboxProcessor;
  readonly dispatch: AppDispatch;
}

function isNetworkOnline(state: NetInfoState): boolean {
  return state.isConnected === true && state.isInternetReachable !== false;
}

export function startNetInfoSyncListener({
  processor,
  dispatch,
}: NetInfoSyncListenerConfig): () => void {
  let wasOnline = false;

  const handleNetInfoChange = (state: NetInfoState): void => {
    const online = isNetworkOnline(state);
    dispatch(setOnlineStatus(online));

    if (online && !wasOnline) {
      void processor.flush();
    }
    wasOnline = online;
  };

  const unsubscribeNetInfo = NetInfo.addEventListener(handleNetInfoChange);

  const handleAppStateChange = (nextState: AppStateStatus): void => {
    if (nextState !== 'active') {
      return;
    }
    void NetInfo.fetch().then((state) => {
      const online = isNetworkOnline(state);
      dispatch(setOnlineStatus(online));
      if (online) {
        void processor.flush();
      }
    });
  };

  const appStateSubscription = AppState.addEventListener(
    'change',
    handleAppStateChange,
  );

  return () => {
    unsubscribeNetInfo();
    appStateSubscription.remove();
  };
}
