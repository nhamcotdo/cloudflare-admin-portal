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
    console.error('Usage: node scripts/reset-password.js <username> <new-password>');
    process.exit(1);
  }

  const [username, newPassword] = args;
  
  const dbPath = path.resolve(__dirname, '../cloudflare_admin.db');
  
  try {
    const db = await open({
      filename: dbPath,
      driver: sqlite3.Database,
    });

    // Check if user exists
    const user = await db.get('SELECT id FROM users WHERE username = ?', [username]);
    if (!user) {
      console.error(`Error: User "${username}" not found.`);
      process.exit(1);
    }

    const passwordHash = hashPassword(newPassword);

    await db.run(
      'UPDATE users SET password_hash = ? WHERE username = ?',
      [passwordHash, username]
    );

    console.log(`Successfully reset password for user: "${username}"`);
  } catch (error) {
    console.error('Failed to reset password:', error);
    process.exit(1);
  }
}

main();
