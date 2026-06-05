import Cloudflare from 'cloudflare';
import { getDb } from './db';
import { decrypt } from './encryption';

/**
 * Retrieves the currently active token from the SQLite database, decrypts it,
 * and initializes the official Cloudflare SDK client.
 */
export async function getActiveCloudflareClient(): Promise<Cloudflare> {
  const db = await getDb();
  
  // Find the token marked as active
  const activeTokenRow = await db.get(
    'SELECT token FROM tokens WHERE is_active = 1 LIMIT 1'
  );
  
  if (!activeTokenRow) {
    throw new Error('No active Cloudflare API token configured.');
  }
  
  // Decrypt the token for the API client
  const decryptedToken = decrypt(activeTokenRow.token);
  
  return new Cloudflare({
    apiToken: decryptedToken,
  });
}
