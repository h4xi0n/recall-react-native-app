import Storage from 'expo-sqlite/kv-store';
import type { AiMode } from '@store/slices/authSlice';

const KV_KEYS = {
  aiMode: 'recall.pref.ai_mode',
  cloudSyncConsent: 'recall.pref.cloud_sync_consent',
  lastSyncAt: 'recall.pref.last_sync_at',
  theme: 'recall.pref.theme',
} as const;

export function getAiMode(): AiMode {
  const raw = Storage.getItemSync(KV_KEYS.aiMode);
  return raw === 'aurx' ? 'aurx' : 'mock';
}

export function setAiModePreference(mode: AiMode): void {
  Storage.setItemSync(KV_KEYS.aiMode, mode);
}

export function getCloudSyncConsent(): boolean {
  return Storage.getItemSync(KV_KEYS.cloudSyncConsent) === 'true';
}

export function setCloudSyncConsentPreference(enabled: boolean): void {
  Storage.setItemSync(KV_KEYS.cloudSyncConsent, enabled ? 'true' : 'false');
}

export function getLastSyncAt(): number | null {
  const raw = Storage.getItemSync(KV_KEYS.lastSyncAt);
  if (!raw) {
    return null;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function setLastSyncAt(timestampMs: number | null): void {
  if (timestampMs === null) {
    Storage.removeItemSync(KV_KEYS.lastSyncAt);
    return;
  }
  Storage.setItemSync(KV_KEYS.lastSyncAt, String(timestampMs));
}

export function getThemePreference(): 'dark' {
  const raw = Storage.getItemSync(KV_KEYS.theme);
  return raw === 'dark' ? 'dark' : 'dark';
}
