import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

let mockDocumentRoot = '';

function uriToFsPath(uriOrPath: string): string {
  if (uriOrPath.startsWith('file://')) {
    return decodeURIComponent(uriOrPath.slice('file://'.length));
  }
  return uriOrPath;
}

function fsPathToUri(fsPath: string): string {
  return `file://${fsPath}`;
}

jest.mock('expo-file-system', () => {
  const mockFs = require('node:fs') as typeof import('node:fs');
  const mockPath = require('node:path') as typeof import('node:path');
  const mockCrypto = require('node:crypto') as typeof import('node:crypto');

  const toFsPath = (uriOrPath: string): string =>
    uriOrPath.startsWith('file://')
      ? decodeURIComponent(uriOrPath.slice('file://'.length))
      : uriOrPath;

  const toUri = (fsPath: string): string => `file://${fsPath}`;

  class MockDirectory {
    readonly uri: string;
    private readonly fsPath: string;

    constructor(...parts: Array<string | { uri: string }>) {
      const resolved = parts.map((part) =>
        typeof part === 'string' ? toFsPath(part) : toFsPath(part.uri),
      );
      this.fsPath = mockPath.join(...resolved);
      this.uri = toUri(this.fsPath);
    }

    get exists(): boolean {
      return (
        mockFs.existsSync(this.fsPath) &&
        mockFs.statSync(this.fsPath).isDirectory()
      );
    }

    create(options?: { intermediates?: boolean; idempotent?: boolean }): void {
      if (this.exists) {
        if (options?.idempotent) {
          return;
        }
        throw new Error(`Directory already exists: ${this.fsPath}`);
      }
      mockFs.mkdirSync(this.fsPath, {
        recursive: Boolean(options?.intermediates),
      });
    }
  }

  class MockFile {
    readonly uri: string;
    private readonly fsPath: string;

    constructor(...parts: Array<string | { uri: string }>) {
      const resolved = parts.map((part) =>
        typeof part === 'string' ? toFsPath(part) : toFsPath(part.uri),
      );
      this.fsPath =
        resolved.length === 1
          ? (resolved[0] ?? '')
          : mockPath.join(...resolved);
      this.uri = toUri(this.fsPath);
    }

    get exists(): boolean {
      return (
        mockFs.existsSync(this.fsPath) && mockFs.statSync(this.fsPath).isFile()
      );
    }

    get size(): number {
      if (!this.exists) {
        return 0;
      }
      return mockFs.statSync(this.fsPath).size;
    }

    async digest(algorithm: string): Promise<string> {
      const normalized = algorithm.toLowerCase().replace('-', '');
      const content = mockFs.readFileSync(this.fsPath);
      return mockCrypto.createHash(normalized).update(content).digest('hex');
    }

    async copy(destination: MockFile): Promise<void> {
      const destPath = toFsPath(destination.uri);
      mockFs.mkdirSync(mockPath.dirname(destPath), { recursive: true });
      mockFs.copyFileSync(this.fsPath, destPath);
    }

    delete(): void {
      if (this.exists) {
        mockFs.unlinkSync(this.fsPath);
      }
    }
  }

  return {
    Directory: MockDirectory,
    File: MockFile,
    Paths: {
      get document() {
        return new MockDirectory(mockDocumentRoot);
      },
    },
  };
});

import {
  RECALL_MEDIA_DIR_NAME,
  createMediaFileStore,
} from '../mediaFileStore';

describe('mediaFileStore (Test #6)', () => {
  let tempRoot: string;
  let sourceDir: string;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'recall-media-test-'));
    mockDocumentRoot = path.join(tempRoot, 'documents');
    sourceDir = path.join(tempRoot, 'source');
    fs.mkdirSync(mockDocumentRoot, { recursive: true });
    fs.mkdirSync(sourceDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('creates recall_media/ directory idempotently', () => {
    const store = createMediaFileStore();
    const dir = store.ensureMediaDirectory();
    expect(dir.exists).toBe(true);
    expect(dir.uri).toContain(RECALL_MEDIA_DIR_NAME);

    // Calling again should not throw
    const second = store.ensureMediaDirectory();
    expect(second.uri).toBe(dir.uri);
  });

  it('copies capture media to recall_media/ and computes SHA-256 checksum', async () => {
    const store = createMediaFileStore();
    const payload = Buffer.from('receipt-image-binary-payload-v1');
    const expectedHash = crypto.createHash('sha256').update(payload).digest('hex');

    const srcPath = path.join(sourceDir, 'receipt.jpg');
    fs.writeFileSync(srcPath, payload);

    const result = await store.persistMediaFile({
      sourceUri: fsPathToUri(srcPath),
      mimeType: 'image/jpeg',
      originalName: 'receipt.jpg',
    });

    expect(result.deduplicated).toBe(false);
    expect(result.sha256Checksum).toBe(expectedHash);
    expect(result.fileName).toBe(`${expectedHash}.jpg`);
    expect(result.mimeType).toBe('image/jpeg');
    expect(result.sizeBytes).toBe(payload.length);
    expect(result.uri).toContain(RECALL_MEDIA_DIR_NAME);

    const storedPath = path.join(mockDocumentRoot, RECALL_MEDIA_DIR_NAME, result.fileName);
    expect(fs.existsSync(storedPath)).toBe(true);
    expect(fs.readFileSync(storedPath)).toEqual(payload);
  });

  it('deduplicates identical files without overwriting the existing managed file', async () => {
    const store = createMediaFileStore();
    const payload = Buffer.from('identical-audio-memo-bytes');

    const firstSrc = path.join(sourceDir, 'memo-1.m4a');
    const secondSrc = path.join(sourceDir, 'memo-2.m4a');
    fs.writeFileSync(firstSrc, payload);
    fs.writeFileSync(secondSrc, payload);

    const first = await store.persistMediaFile({
      sourceUri: fsPathToUri(firstSrc),
      mimeType: 'audio/m4a',
      originalName: 'memo-1.m4a',
    });

    const managedPath = uriToFsPath(first.uri);
    const statBefore = fs.statSync(managedPath);

    const second = await store.persistMediaFile({
      sourceUri: fsPathToUri(secondSrc),
      mimeType: 'audio/m4a',
      originalName: 'memo-2.m4a',
    });

    const statAfter = fs.statSync(managedPath);

    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.uri).toBe(first.uri);
    expect(second.sha256Checksum).toBe(first.sha256Checksum);
    expect(statAfter.mtimeMs).toBe(statBefore.mtimeMs);
  });

  it('throws when sourceUri is empty or source file does not exist', async () => {
    const store = createMediaFileStore();

    await expect(
      store.persistMediaFile({ sourceUri: '   ' }),
    ).rejects.toThrow('sourceUri is empty');

    await expect(
      store.persistMediaFile({
        sourceUri: fsPathToUri(path.join(sourceDir, 'missing.pdf')),
        mimeType: 'application/pdf',
      }),
    ).rejects.toThrow('does not exist');
  });

  it('deletes only files inside recall_media/', async () => {
    const store = createMediaFileStore();
    const srcPath = path.join(sourceDir, 'doc.pdf');
    fs.writeFileSync(srcPath, 'pdf-content');

    const persisted = await store.persistMediaFile({
      sourceUri: fsPathToUri(srcPath),
      mimeType: 'application/pdf',
      originalName: 'doc.pdf',
    });

    // Outside recall_media/ must not be deleted
    await expect(store.deleteMediaFile(fsPathToUri(srcPath))).resolves.toBe(false);
    expect(fs.existsSync(srcPath)).toBe(true);

    // Inside recall_media/ is deleted
    await expect(store.deleteMediaFile(persisted.uri)).resolves.toBe(true);
    expect(fs.existsSync(uriToFsPath(persisted.uri))).toBe(false);

    // Deleting again returns false
    await expect(store.deleteMediaFile(persisted.uri)).resolves.toBe(false);
  });
});
