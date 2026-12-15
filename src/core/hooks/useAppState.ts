import { useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

export interface UseAppStateOptions {
  readonly onForeground?: () => void;
  readonly onBackground?: () => void;
}

function normalizeAppState(status: string | null | undefined): AppStateStatus {
  if (
    status === 'active' ||
    status === 'background' ||
    status === 'inactive' ||
    status === 'unknown' ||
    status === 'extension'
  ) {
    return status;
  }
  return 'unknown';
}

export function useAppState(options?: UseAppStateOptions): AppStateStatus {
  const initial = normalizeAppState(AppState.currentState);
  const [appState, setAppState] = useState<AppStateStatus>(initial);
  const prevStateRef = useRef<AppStateStatus>(initial);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const prevState = prevStateRef.current;
      prevStateRef.current = nextState;
      setAppState(nextState);

      if (prevState !== 'active' && nextState === 'active') {
        optionsRef.current?.onForeground?.();
      } else if (prevState === 'active' && nextState !== 'active') {
        optionsRef.current?.onBackground?.();
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  return appState;
}
