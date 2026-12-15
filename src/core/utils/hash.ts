import * as Crypto from 'expo-crypto';

export async function sha256String(input: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
}

export async function buildIdempotencyKey(
  operation: string,
  entityId: string,
  version: string | number = 1,
): Promise<string> {
  return sha256String(`${operation}:${entityId}:${String(version)}`);
}
