export interface NavigationDebounce {
  readonly canNavigate: (routeKey: string, nowMs?: number) => boolean;
  readonly run: (routeKey: string, navigateFn: () => void, nowMs?: number) => boolean;
  readonly reset: () => void;
}

const DEFAULT_DEBOUNCE_WINDOW_MS = 400;

export function createNavigationDebounce(
  windowMs: number = DEFAULT_DEBOUNCE_WINDOW_MS,
): NavigationDebounce {
  let lastRouteKey: string | null = null;
  let lastTimestampMs = 0;

  const canNavigate = (routeKey: string, nowMs: number = Date.now()): boolean => {
    if (lastRouteKey === routeKey && nowMs - lastTimestampMs < windowMs) {
      return false;
    }
    lastRouteKey = routeKey;
    lastTimestampMs = nowMs;
    return true;
  };

  const run = (
    routeKey: string,
    navigateFn: () => void,
    nowMs: number = Date.now(),
  ): boolean => {
    if (!canNavigate(routeKey, nowMs)) {
      return false;
    }
    navigateFn();
    return true;
  };

  const reset = (): void => {
    lastRouteKey = null;
    lastTimestampMs = 0;
  };

  return { canNavigate, run, reset };
}
