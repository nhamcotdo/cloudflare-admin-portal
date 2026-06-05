import Cloudflare from 'cloudflare';
import { getDb } from './db';
import { decrypt } from './encryption';
import { getSessionUser } from './auth';

/**
 * Retrieves the Cloudflare client and its corresponding token ID from the SQLite database.
 * If tokenId is provided, fetches that specific token after verifying user access.
 * If zoneId is provided, looks up the token owning that zone after verifying user access.
 * Otherwise, falls back to the logged-in user's active token.
 */
export async function getCloudflareClient(
  tokenId?: string, 
  zoneId?: string, 
  requiredPermission?: 'dns' | 'cache' | 'rules'
): Promise<{ client: Cloudflare; tokenId: string; decryptedToken: string }> {
  const session = await getSessionUser();
  if (!session) {
    throw new Error('Unauthorized: No valid login session.');
  }
  const currentUserId = session.userId;

  const db = await getDb();
  let tokenRow;
  
  if (tokenId) {
    // Check if token is owned by user or shared with them
    tokenRow = await db.get(
      `SELECT t.id, t.token FROM tokens t
       WHERE t.id = ? AND (
         t.owner_user_id = ?
         OR EXISTS (
           SELECT 1 FROM shares s 
           WHERE s.to_user_id = ? AND s.share_type = 'token' AND s.target_id = t.id
           AND (? IS NULL OR ',' || s.permissions || ',' LIKE '%,' || ? || ',%')
         )
         OR EXISTS (
           SELECT 1 FROM shares s 
           WHERE s.to_user_id = ? AND s.share_type = 'all' AND s.from_user_id = t.owner_user_id
           AND (? IS NULL OR ',' || s.permissions || ',' LIKE '%,' || ? || ',%')
         )
       )`,
      [
        tokenId, 
        currentUserId, 
        currentUserId, requiredPermission || null, requiredPermission || null,
        currentUserId, requiredPermission || null, requiredPermission || null
      ]
    );
  } else if (zoneId) {
    // Check if zone is owned by user or shared with them
    tokenRow = await db.get(
      `SELECT t.id, t.token FROM tokens t
       JOIN zones z ON t.id = z.token_id
       WHERE z.id = ? AND (
         t.owner_user_id = ?
         OR EXISTS (
           SELECT 1 FROM shares s
           WHERE s.to_user_id = ?
           AND (
             (s.share_type = 'domain' AND s.target_id = z.id)
             OR (s.share_type = 'token' AND s.target_id = t.id)
             OR (s.share_type = 'all' AND s.from_user_id = t.owner_user_id)
           )
           AND (? IS NULL OR ',' || s.permissions || ',' LIKE '%,' || ? || ',%')
         )
       )`,
      [zoneId, currentUserId, currentUserId, requiredPermission || null, requiredPermission || null]
    );
  } else {
    // Fallback to current user's active token
    tokenRow = await db.get(
      'SELECT id, token FROM tokens WHERE owner_user_id = ? AND is_active = 1 LIMIT 1',
      [currentUserId]
    );
  }
  
  if (!tokenRow) {
    throw new Error(
      requiredPermission 
        ? `Access denied: You do not have '${requiredPermission}' permission for this resource.` 
        : 'Access denied: You do not have permissions for this resource or token.'
    );
  }
  
  // Decrypt the token for the API client
  const decryptedToken = decrypt(tokenRow.token);
  
  const client = new Cloudflare({
    apiToken: decryptedToken,
  });

  return { client, tokenId: tokenRow.id, decryptedToken };
}

/**
 * Retrieves the currently active Cloudflare SDK client for the current user.
 * Optionally looks up the token associated with a specific zoneId.
 */
export async function getActiveCloudflareClient(zoneId?: string, requiredPermission?: 'dns' | 'cache' | 'rules'): Promise<Cloudflare> {
  const { client } = await getCloudflareClient(undefined, zoneId, requiredPermission);
  return client;
}
