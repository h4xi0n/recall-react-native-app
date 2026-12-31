import { useCallback, useEffect, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { getOutboxCounts } from '@db/repositories/outboxRepository';
import { createAiService } from '@services/ai/aiServiceFactory';
import {
  getAiMode,
  getCloudSyncConsent,
  getLastSyncAt,
  setLastSyncAt,
} from '@services/storage/kvPreferences';
import { getCredentials } from '@services/storage/secureCredentials';
import {
  createAiOutboxDispatcher,
  createOutboxProcessor,
  registerActiveOutboxProcessor,
} from '@services/sync/outboxProcessor';
import { useAppDispatch } from '@store/index';
import {
  setAiMode,
  setCloudSyncConsent,
  setScopeConfig,
} from '@store/slices/authSlice';
import {
  recordSyncError,
  recordSyncSuccess,
  setDeadLetterCount,
  setPendingCount,
  setSyncing,
} from '@store/slices/syncSlice';
import { startNetInfoSyncListener } from './NetInfoSyncListener';

export interface AppBootstrapState {
  readonly isReady: boolean;
  readonly bootstrapError: string | null;
  readonly retry: () => void;
}

export function useAppBootstrap(): AppBootstrapState {
  const db = useSQLiteContext();
  const dispatch = useAppDispatch();
  const [isReady, setIsReady] = useState(false);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const retry = useCallback(() => {
    setBootstrapError(null);
    setIsReady(false);
    setRetryCount((count) => count + 1);
  }, []);

  useEffect(() => {
    let isMounted = true;
    let stopSyncListener: (() => void) | undefined;

    async function hydrate(): Promise<void> {
      try {
        const [credentials, outboxCounts] = await Promise.all([
          getCredentials(),
          getOutboxCounts(db),
        ]);

        if (!isMounted) {
          return;
        }

        const savedMode = getAiMode();
        const cloudSyncConsent = getCloudSyncConsent();
        const lastSyncAt = getLastSyncAt();

        dispatch(setAiMode(savedMode));
        dispatch(setCloudSyncConsent(cloudSyncConsent));
        dispatch(
          setScopeConfig({
            baseUrl: credentials.baseUrl,
            orgId: credentials.orgId,
            projectId: credentials.projectId,
          }),
        );

        dispatch(setPendingCount(outboxCounts.actionableCount));
        dispatch(setDeadLetterCount(outboxCounts.deadLetter));
        if (lastSyncAt !== null) {
          dispatch(recordSyncSuccess(lastSyncAt));
        }

        const dispatchOperation = createAiOutboxDispatcher({
          db,
          getAiService: async () => {
            const latestCredentials = await getCredentials();
            return createAiService({
              mode: getAiMode(),
              baseUrl: latestCredentials.baseUrl,
              authToken: latestCredentials.authToken,
              orgId: latestCredentials.orgId,
              projectId: latestCredentials.projectId,
              db,
            });
          },
          getCloudSyncConsent: () => getCloudSyncConsent(),
        });

        const processor = createOutboxProcessor({
          db,
          dispatchOperation,
          onSyncStart: () => {
            dispatch(setSyncing(true));
          },
          onCountsChanged: (counts) => {
            dispatch(setPendingCount(counts.actionableCount));
            dispatch(setDeadLetterCount(counts.deadLetter));
          },
          onSyncSuccess: (timestampMs) => {
            setLastSyncAt(timestampMs);
            dispatch(recordSyncSuccess(timestampMs));
          },
          onSyncError: (errorMessage) => {
            dispatch(recordSyncError(errorMessage));
          },
        });

        registerActiveOutboxProcessor(processor);
        stopSyncListener = startNetInfoSyncListener({ processor, dispatch });
        setIsReady(true);
      } catch (error) {
        if (!isMounted) {
          return;
        }
        const message =
          error instanceof Error ? error.message : 'Failed to bootstrap app';
        setBootstrapError(message);
        setIsReady(true);
      }
    }

    void hydrate();

    return () => {
      isMounted = false;
      registerActiveOutboxProcessor(null);
      stopSyncListener?.();
    };
  }, [db, dispatch, retryCount]);

  return { isReady, bootstrapError, retry };
}
