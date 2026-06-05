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
      CREATE TABLE IF NOT EXISTS zones (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        status TEXT NOT NULL,
        paused INTEGER DEFAULT 0,
        type TEXT NOT NULL,
        development_mode INTEGER DEFAULT 0,
        name_servers TEXT,
        original_name_servers TEXT,
        token_id TEXT NOT NULL,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (token_id) REFERENCES tokens (id) ON DELETE CASCADE
      );
    `);

    return db;
  })();

  return dbInstancePromise;
}
