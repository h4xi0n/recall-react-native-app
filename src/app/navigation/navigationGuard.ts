/** Prevents duplicate navigation pushes to the same `routeKey` within `windowMs`. */
export interface NavigationDebounce {
  run: (routeKey: string, action: () => void) => boolean;
  reset: () => void;
}

/** Creates a stateful navigation debouncer with a configurable time window (default 400 ms). */
export function createNavigationDebounce(
  windowMs: number = 400,
  nowMs: () => number = () => Date.now(),
): NavigationDebounce {
  let lastKey: string | null = null;
  let lastTimestamp = -Infinity;

  return {
    run(routeKey: string, action: () => void): boolean {
      const now = nowMs();
      if (lastKey === routeKey && now - lastTimestamp < windowMs) {
        return false;
      }
      lastKey = routeKey;
      lastTimestamp = now;
      action();
      return true;
    },
    reset(): void {
      lastKey = null;
      lastTimestamp = -Infinity;
    },
  };
}

/** Creates an Android hardware-back handler that closes an open modal or cancels active AI streaming first. */
export function createBackCancelGuard(
  isStreaming: () => boolean,
  stopStreaming: () => void,
  closeModal?: () => boolean,
): () => boolean {
  return () => {
    if (closeModal && closeModal()) {
      return true;
    }
    if (isStreaming()) {
      stopStreaming();
      return true;
    }
    return false;
  };
}
