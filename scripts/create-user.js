/* eslint-disable */
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const path = require('path');
const crypto = require('crypto');

// Password hashing function (matches PBKDF2 in src/lib/auth.ts)
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length < 2) {
    console.error('Usage: node scripts/create-user.js <username> <password>');
    process.exit(1);
  }

  const [username, password] = args;
  
  const dbPath = path.resolve(__dirname, '../cloudflare_admin.db');
  
  try {
    const db = await open({
      filename: dbPath,
      driver: sqlite3.Database,
    });

    // Ensure users and tokens tables exist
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
    `);

    const userId = crypto.randomUUID();
    const passwordHash = hashPassword(password);

    await db.run(
      'INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)',
      [userId, username, passwordHash]
    );

    console.log(`Successfully created user: "${username}" with ID: ${userId}`);
    
    // Check if there are existing tokens with no owner_user_id, and assign them to this first user
    const tokensCount = await db.get('SELECT COUNT(*) as count FROM tokens WHERE owner_user_id IS NULL');
    if (tokensCount && tokensCount.count > 0) {
      await db.run('UPDATE tokens SET owner_user_id = ? WHERE owner_user_id IS NULL', [userId]);
      console.log(`Assigned ${tokensCount.count} orphaned API tokens to "${username}"`);
    }

  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT') {
      console.error(`Error: Username "${username}" already exists.`);
    } else {
      console.error('Failed to create user:', error);
    }
    process.exit(1);
  }
}

main();
