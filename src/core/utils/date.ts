export function nowEpochMs(): number {
  return Date.now();
}

export function formatShortDate(epochMs: number): string {
  const date = new Date(epochMs);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(epochMs: number): string {
  const date = new Date(epochMs);
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatRelativeTime(epochMs: number, nowMs: number = Date.now()): string {
  const diffMs = nowMs - epochMs;
  const absDiffSec = Math.floor(Math.abs(diffMs) / 1000);

  if (absDiffSec < 60) {
    return diffMs >= 0 ? 'Just now' : 'In a moment';
  }

  const absDiffMin = Math.floor(absDiffSec / 60);
  if (absDiffMin < 60) {
    return diffMs >= 0 ? `${absDiffMin}m ago` : `In ${absDiffMin}m`;
  }

  const absDiffHours = Math.floor(absDiffMin / 60);
  if (absDiffHours < 24) {
    return diffMs >= 0 ? `${absDiffHours}h ago` : `In ${absDiffHours}h`;
  }

  const absDiffDays = Math.floor(absDiffHours / 24);
  if (absDiffDays < 7) {
    return diffMs >= 0 ? `${absDiffDays}d ago` : `In ${absDiffDays}d`;
  }

  return formatShortDate(epochMs);
}
