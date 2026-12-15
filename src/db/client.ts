import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { INITIAL_MIGRATION_SQL } from './migrations/initialSql';
import { schema } from './schema';

export type RecallDb = ExpoSQLiteDatabase<typeof schema>;

const CURRENT_SCHEMA_VERSION = 1;

export function getDrizzleDb(db: SQLiteDatabase): RecallDb {
  return drizzle(db, { schema });
}

export async function migrateDbIfNeeded(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await db.execAsync('PRAGMA journal_mode = WAL;');

  const versionRow = await db.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version;',
  );
  const currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion >= CURRENT_SCHEMA_VERSION) {
    return;
  }

  await db.withTransactionAsync(async () => {
    await db.execAsync(INITIAL_MIGRATION_SQL);
    await db.execAsync(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION};`);
  });
}
