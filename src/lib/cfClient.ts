import Cloudflare from 'cloudflare';
import { getDb } from './db';
import { decrypt } from './encryption';

/**
 * Retrieves the Cloudflare client and its corresponding token ID from the SQLite database.
 * If tokenId is provided, fetches that specific token.
 * If zoneId is provided, looks up the token owning that zone.
 * Otherwise, falls back to the active token.
 */
export async function getCloudflareClient(tokenId?: string, zoneId?: string): Promise<{ client: Cloudflare; tokenId: string }> {
  const db = await getDb();
  let tokenRow;
  
  if (tokenId) {
    tokenRow = await db.get(
      'SELECT id, token FROM tokens WHERE id = ?',
      [tokenId]
    );
  } else if (zoneId) {
    tokenRow = await db.get(
      'SELECT t.id, t.token FROM tokens t JOIN zones z ON t.id = z.token_id WHERE z.id = ?',
      [zoneId]
    );
  }
  
  if (!tokenRow) {
    // Fallback to active token
    tokenRow = await db.get(
      'SELECT id, token FROM tokens WHERE is_active = 1 LIMIT 1'
    );
  }
  
  if (!tokenRow) {
    throw new Error('No appropriate Cloudflare API token found in database.');
  }
  
  // Decrypt the token for the API client
  const decryptedToken = decrypt(tokenRow.token);
  
  const client = new Cloudflare({
    apiToken: decryptedToken,
  });

  return { client, tokenId: tokenRow.id };
}

/**
 * Retrieves the currently active Cloudflare SDK client.
 * Optionally looks up the token associated with a specific zoneId.
 */
export async function getActiveCloudflareClient(zoneId?: string): Promise<Cloudflare> {
  const { client } = await getCloudflareClient(undefined, zoneId);
  return client;
}
