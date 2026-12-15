import * as SecureStore from 'expo-secure-store';

const KEYS = {
  authToken: 'recall.aurx.auth_token',
  orgId: 'recall.aurx.org_id',
  projectId: 'recall.aurx.project_id',
  baseUrl: 'recall.aurx.base_url',
} as const;

export interface SecureCredentials {
  readonly authToken: string | null;
  readonly orgId: string | null;
  readonly projectId: string | null;
  readonly baseUrl: string | null;
}

export async function getAuthToken(): Promise<string | null> {
  return SecureStore.getItemAsync(KEYS.authToken);
}

export async function setAuthToken(token: string | null): Promise<void> {
  if (token === null || token.trim().length === 0) {
    await SecureStore.deleteItemAsync(KEYS.authToken);
    return;
  }
  await SecureStore.setItemAsync(KEYS.authToken, token.trim());
}

export async function getCredentials(): Promise<SecureCredentials> {
  const [authToken, orgId, projectId, baseUrl] = await Promise.all([
    SecureStore.getItemAsync(KEYS.authToken),
    SecureStore.getItemAsync(KEYS.orgId),
    SecureStore.getItemAsync(KEYS.projectId),
    SecureStore.getItemAsync(KEYS.baseUrl),
  ]);

  return {
    authToken,
    orgId,
    projectId,
    baseUrl,
  };
}

async function writeOptionalKey(
  key: string,
  value: string | null | undefined,
): Promise<void> {
  if (value === undefined) {
    return;
  }
  if (value === null || value.trim().length === 0) {
    await SecureStore.deleteItemAsync(key);
    return;
  }
  await SecureStore.setItemAsync(key, value.trim());
}

export async function setCredentials(
  partial: Partial<SecureCredentials>,
): Promise<void> {
  await Promise.all([
    writeOptionalKey(KEYS.authToken, partial.authToken),
    writeOptionalKey(KEYS.orgId, partial.orgId),
    writeOptionalKey(KEYS.projectId, partial.projectId),
    writeOptionalKey(KEYS.baseUrl, partial.baseUrl),
  ]);
}

export async function clearCredentials(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEYS.authToken),
    SecureStore.deleteItemAsync(KEYS.orgId),
    SecureStore.deleteItemAsync(KEYS.projectId),
    SecureStore.deleteItemAsync(KEYS.baseUrl),
  ]);
}
