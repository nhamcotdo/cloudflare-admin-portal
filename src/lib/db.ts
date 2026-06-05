import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import path from 'path';

let dbInstancePromise: Promise<Database> | null = null;

/**
 * Get the initialized SQLite database connection instance.
 * Reuses the connection across multiple API invocations and handles concurrent requests safely.
 */
export function getDb(): Promise<Database> {
  if (dbInstancePromise) {
    return dbInstancePromise;
  }

  dbInstancePromise = (async () => {
    // Resolve the database path relative to the process working directory
    const dbPath = path.resolve(process.cwd(), 'cloudflare_admin.db');
    
    const db = await open({
      filename: dbPath,
      driver: sqlite3.Database,
    });

    // Create required tables if they do not exist
    await db.exec(`
      CREATE TABLE IF NOT EXISTS tokens (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        token TEXT NOT NULL,
        is_active INTEGER DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    return db;
  })();

  return dbInstancePromise;
}
