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

    // Enable Write-Ahead Logging (WAL) for concurrent read/write support in cluster mode
    await db.exec('PRAGMA journal_mode=WAL;');

    // Create required tables if they do not exist
    await db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS tokens (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        token TEXT NOT NULL,
        is_active INTEGER DEFAULT 0,
        owner_user_id TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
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
      CREATE TABLE IF NOT EXISTS shares (
        id TEXT PRIMARY KEY,
        from_user_id TEXT NOT NULL,
        to_user_id TEXT NOT NULL,
        share_type TEXT NOT NULL,
        target_id TEXT,
        permissions TEXT DEFAULT 'dns,cache,rules',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (from_user_id) REFERENCES users (id) ON DELETE CASCADE,
        FOREIGN KEY (to_user_id) REFERENCES users (id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS auto_block_settings (
        zone_id TEXT PRIMARY KEY,
        enabled INTEGER DEFAULT 0,
        action_mode TEXT DEFAULT 'block',
        max_requests INTEGER DEFAULT 200,
        max_percent REAL DEFAULT 15.0,
        window_minutes INTEGER DEFAULT 5,
        scan_interval_minutes INTEGER DEFAULT 5,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (zone_id) REFERENCES zones (id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS auto_block_logs (
        id TEXT PRIMARY KEY,
        zone_id TEXT NOT NULL,
        ip_address TEXT NOT NULL,
        requests_count INTEGER NOT NULL,
        traffic_percent REAL DEFAULT 0.0,
        action_taken TEXT NOT NULL,
        reason TEXT,
        rule_id TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (zone_id) REFERENCES zones (id) ON DELETE CASCADE
      );
    `);

    // Perform a dynamic table migration to add owner_user_id if migrating from old db schema
    try {
      await db.exec('ALTER TABLE tokens ADD COLUMN owner_user_id TEXT REFERENCES users(id) ON DELETE CASCADE');
    } catch (e) {
      // Column already exists, safe to ignore
    }

    // Perform dynamic migration for shares table permissions column
    try {
      await db.exec("ALTER TABLE shares ADD COLUMN permissions TEXT DEFAULT 'dns,cache,rules'");
    } catch (e) {
      // Column already exists, safe to ignore
    }

    return db;
  })();

  return dbInstancePromise;
}
