import { Directory, File, Paths } from 'expo-file-system';

export const RECALL_MEDIA_DIR_NAME = 'recall_media';

export interface PersistMediaInput {
  readonly sourceUri: string;
  readonly mimeType?: string | null;
  readonly originalName?: string | null;
}

export interface ManagedMediaFile {
  readonly uri: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly sha256Checksum: string;
  readonly deduplicated: boolean;
}

export interface MediaFileStore {
  getMediaDirectory: () => Directory;
  ensureMediaDirectory: () => Directory;
  persistMediaFile: (input: PersistMediaInput) => Promise<ManagedMediaFile>;
  deleteMediaFile: (uri: string) => Promise<boolean>;
}

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'audio/m4a': '.m4a',
  'audio/mp4': '.m4a',
  'audio/aac': '.aac',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/webm': '.webm',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/markdown': '.md',
  'application/json': '.json',
};

const EXTENSION_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.m4a': 'audio/m4a',
  '.aac': 'audio/aac',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.json': 'application/json',
};

function extractExtension(value?: string | null): string | null {
  if (!value) {
    return null;
  }
  const withoutQuery = value.split('?')[0] ?? value;
  const lastSegment = withoutQuery.split('/').pop() ?? withoutQuery;
  const dotIndex = lastSegment.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === lastSegment.length - 1) {
    return null;
  }
  const ext = lastSegment.slice(dotIndex).toLowerCase();
  return /^\.[a-z0-9]{1,8}$/.test(ext) ? ext : null;
}

function resolveExtension(
  sourceUri: string,
  mimeType?: string | null,
  originalName?: string | null,
): string {
  const fromOriginal = extractExtension(originalName);
  if (fromOriginal) {
    return fromOriginal;
  }
  if (mimeType) {
    const normalizedMime = mimeType.toLowerCase().split(';')[0]?.trim();
    if (normalizedMime && MIME_TO_EXTENSION[normalizedMime]) {
      return MIME_TO_EXTENSION[normalizedMime];
    }
  }
  const fromSource = extractExtension(sourceUri);
  if (fromSource) {
    return fromSource;
  }
  return '.bin';
}

function resolveMimeType(
  extension: string,
  mimeType?: string | null,
): string {
  if (mimeType && mimeType.trim().length > 0) {
    return mimeType.trim();
  }
  return EXTENSION_TO_MIME[extension] ?? 'application/octet-stream';
}

export function createMediaFileStore(): MediaFileStore {
  const getMediaDirectory = (): Directory =>
    new Directory(Paths.document, RECALL_MEDIA_DIR_NAME);

  const ensureMediaDirectory = (): Directory => {
    const mediaDir = getMediaDirectory();
    if (!mediaDir.exists) {
      mediaDir.create({ intermediates: true, idempotent: true });
    }
    return mediaDir;
  };

  const persistMediaFile = async (
    input: PersistMediaInput,
  ): Promise<ManagedMediaFile> => {
    const trimmedUri = input.sourceUri.trim();
    if (!trimmedUri) {
      throw new Error('Cannot persist media file: sourceUri is empty.');
    }

    const mediaDir = ensureMediaDirectory();
    const sourceFile = new File(trimmedUri);
    if (!sourceFile.exists) {
      throw new Error(`Source media file does not exist: ${trimmedUri}`);
    }

    const rawDigest = await sourceFile.digest('SHA-256');
    const sha256Checksum = rawDigest.toLowerCase();
    const extension = resolveExtension(
      trimmedUri,
      input.mimeType,
      input.originalName,
    );
    const resolvedMimeType = resolveMimeType(extension, input.mimeType);
    const fileName = `${sha256Checksum}${extension}`;
    const destFile = new File(mediaDir, fileName);

    if (destFile.exists) {
      const existingSize = destFile.size || sourceFile.size || 0;
      return {
        uri: destFile.uri,
        fileName,
        mimeType: resolvedMimeType,
        sizeBytes: existingSize,
        sha256Checksum,
        deduplicated: true,
      };
    }

    await sourceFile.copy(destFile);
    const copiedSize = destFile.size || sourceFile.size || 0;

    return {
      uri: destFile.uri,
      fileName,
      mimeType: resolvedMimeType,
      sizeBytes: copiedSize,
      sha256Checksum,
      deduplicated: false,
    };
  };

  const deleteMediaFile = async (uri: string): Promise<boolean> => {
    const mediaDir = getMediaDirectory();
    if (!uri.startsWith(mediaDir.uri)) {
      return false;
    }
    const targetFile = new File(uri);
    if (!targetFile.exists) {
      return false;
    }
    targetFile.delete();
    return true;
  };

  return {
    getMediaDirectory,
    ensureMediaDirectory,
    persistMediaFile,
    deleteMediaFile,
  };
}

export const mediaFileStore = createMediaFileStore();
