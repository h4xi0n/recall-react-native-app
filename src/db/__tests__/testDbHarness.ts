import * as fs from 'node:fs';
import * as path from 'node:path';
import Database from 'better-sqlite3';
import type { SQLiteDatabase } from 'expo-sqlite';
import { createMemory } from '@db/repositories/memoryRepository';
import type { MemoryRow } from '@db/schema';

const INITIAL_SQL_PATH = path.resolve(
  __dirname,
  '../migrations/0001_initial.sql',
);

function normalizeParams(params?: unknown): unknown[] {
  if (!Array.isArray(params)) {
    return [];
  }
  return params.map((value) => {
    if (value === undefined || value === null) {
      return null;
    }
    if (typeof value === 'boolean') {
      return value ? 1 : 0;
    }
    return value;
  });
}

export function createTestDb(): SQLiteDatabase {
  const nativeDb = new Database(':memory:');
  nativeDb.exec('PRAGMA foreign_keys = ON;');

  const migrationSql = fs.readFileSync(INITIAL_SQL_PATH, 'utf8');
  nativeDb.exec(migrationSql);
  nativeDb.exec('PRAGMA user_version = 1;');

  let txDepth = 0;

  const adapter = {
    execAsync: async (source: string): Promise<void> => {
      nativeDb.exec(source);
    },
    runAsync: async (source: string, ...params: unknown[]) => {
      const bound =
        params.length === 1 && Array.isArray(params[0])
          ? normalizeParams(params[0])
          : normalizeParams(params);
      const stmt = nativeDb.prepare(source);
      const res = stmt.run(...bound);
      return {
        changes: Number(res.changes),
        lastInsertRowId: Number(res.lastInsertRowid),
      };
    },
    getFirstAsync: async <T>(
      source: string,
      ...params: unknown[]
    ): Promise<T | null> => {
      const bound =
        params.length === 1 && Array.isArray(params[0])
          ? normalizeParams(params[0])
          : normalizeParams(params);
      const stmt = nativeDb.prepare(source);
      const row = stmt.get(...bound) as T | undefined;
      return row ?? null;
    },
    getAllAsync: async <T>(
      source: string,
      ...params: unknown[]
    ): Promise<T[]> => {
      const bound =
        params.length === 1 && Array.isArray(params[0])
          ? normalizeParams(params[0])
          : normalizeParams(params);
      const stmt = nativeDb.prepare(source);
      return stmt.all(...bound) as T[];
    },
    withTransactionAsync: async (task: () => Promise<void>): Promise<void> => {
      const isOuter = txDepth === 0;
      const savepoint = `sp_${txDepth}`;
      txDepth += 1;

      if (isOuter) {
        nativeDb.exec('BEGIN;');
      } else {
        nativeDb.exec(`SAVEPOINT ${savepoint};`);
      }

      try {
        await task();
        if (isOuter) {
          nativeDb.exec('COMMIT;');
        } else {
          nativeDb.exec(`RELEASE SAVEPOINT ${savepoint};`);
        }
      } catch (err) {
        if (isOuter) {
          nativeDb.exec('ROLLBACK;');
        } else {
          nativeDb.exec(`ROLLBACK TO SAVEPOINT ${savepoint};`);
        }
        throw err;
      } finally {
        txDepth -= 1;
      }
    },
    prepareSync: (source: string) => {
      const stmt = nativeDb.prepare(source);
      return {
        executeSync: (params?: unknown[]) => {
          const bound = normalizeParams(params);
          if (stmt.reader) {
            stmt.raw(false);
          }
          const upper = source.trimStart().toUpperCase();
          const isSelect =
            upper.startsWith('SELECT') ||
            upper.startsWith('PRAGMA') ||
            upper.startsWith('WITH') ||
            upper.includes('RETURNING');

          if (isSelect) {
            const rows = stmt.all(...bound);
            return {
              changes: 0,
              lastInsertRowId: 0,
              getAllSync: () => rows,
              getFirstSync: () => rows[0] ?? null,
            };
          }

          const res = stmt.run(...bound);
          return {
            changes: Number(res.changes),
            lastInsertRowId: Number(res.lastInsertRowid),
            getAllSync: () => [],
            getFirstSync: () => null,
          };
        },
        executeForRawResultSync: (params?: unknown[]) => {
          const bound = normalizeParams(params);
          if (!stmt.reader) {
            stmt.run(...bound);
            return { getAllSync: () => [] };
          }
          stmt.raw(true);
          const rows = stmt.all(...bound);
          stmt.raw(false);
          return {
            getAllSync: () => rows,
          };
        },
        finalizeSync: () => {},
      };
    },
    closeAsync: async (): Promise<void> => {
      nativeDb.close();
    },
    closeSync: (): void => {
      nativeDb.close();
    },
  };

  return adapter as unknown as SQLiteDatabase;
}

export async function seedMemoryFixture(
  db: SQLiteDatabase,
  overrides?: Partial<{
    id: string;
    title: string;
    summary: string;
    body: string;
    category: 'note' | 'expense' | 'reminder' | 'event' | 'document' | 'voice';
    tags: string[];
    isArchived: boolean;
    nowMs: number;
  }>,
): Promise<MemoryRow> {
  return createMemory(db, {
    id: overrides?.id,
    title: overrides?.title ?? 'Sample Memory',
    summary: overrides?.summary ?? 'Sample summary',
    body: overrides?.body ?? 'Sample memory body text for testing',
    category: overrides?.category ?? 'note',
    tags: overrides?.tags ?? ['test'],
    isArchived: overrides?.isArchived ?? false,
    nowMs: overrides?.nowMs ?? 1_700_000_000_000,
  });
}
