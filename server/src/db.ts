import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { open, type Database } from 'sqlite';
import sqlite3 from 'sqlite3';
import { config } from './config';

export type Db = Database<sqlite3.Database, sqlite3.Statement>;

export async function openDatabase(): Promise<Db> {
  await mkdir(path.dirname(config.databaseFile), { recursive: true });

  const db: Db = await open({
    filename: config.databaseFile,
    driver: sqlite3.Database,
  });

  // SQLite ignores foreign keys unless each connection turns them on.
  await db.exec('PRAGMA foreign_keys = ON');
  await db.migrate({ migrationsPath: config.migrationsPath });

  return db;
}

let lastWrite: Promise<unknown> = Promise.resolve();

/**
 * Runs `work` in a transaction. All requests share one SQLite connection, so writes
 * queue here; otherwise one request's writes could land in another's transaction.
 */
export function transaction<T>(db: Db, work: () => Promise<T>): Promise<T> {
  const result = lastWrite.then(async () => {
    await db.exec('BEGIN IMMEDIATE');
    try {
      const value = await work();
      await db.exec('COMMIT');
      return value;
    } catch (error) {
      await db.exec('ROLLBACK');
      throw error;
    }
  });
  lastWrite = result.catch(() => undefined);
  return result;
}
