import { NextResponse } from 'next/server';
import { getCloudflareClient } from '@/lib/cfClient';
import { getDb } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';

// GET: List all domains (zones) accessible to the current user (owned + shared)
export async function GET(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const tokenIdParam = searchParams.get('tokenId') || undefined;
    const forceRefresh = searchParams.get('refresh') === 'true';

    const db = await getDb();

    // Determine target tokens to sync from Cloudflare
    // We can only refresh tokens we own or tokens shared with us (individual token share or 'all' share)
    let tokensToSync: { id: string; label: string }[] = [];
    if (tokenIdParam) {
      const token = await db.get(
        `SELECT id, label FROM tokens WHERE id = ? AND (
          owner_user_id = ? 
          OR EXISTS (SELECT 1 FROM shares WHERE to_user_id = ? AND share_type = 'token' AND target_id = ?)
          OR EXISTS (SELECT 1 FROM shares s JOIN tokens t ON s.from_user_id = t.owner_user_id WHERE s.to_user_id = ? AND s.share_type = 'all' AND t.id = ?)
        )`,
        [tokenIdParam, session.userId, session.userId, tokenIdParam, session.userId, tokenIdParam]
      );
      if (token) tokensToSync.push(token);
    } else {
      tokensToSync = await db.all(
        `SELECT id, label FROM tokens WHERE owner_user_id = ?
         UNION
         SELECT t.id, t.label FROM tokens t
         JOIN shares s ON t.id = s.target_id
         WHERE s.to_user_id = ? AND s.share_type = 'token'
         UNION
         SELECT t.id, t.label FROM tokens t
         JOIN shares s ON t.owner_user_id = s.from_user_id
         WHERE s.to_user_id = ? AND s.share_type = 'all'`,
        [session.userId, session.userId, session.userId]
      );
    }

    // If sync is requested or no zones are cached, fetch from Cloudflare API
    if (forceRefresh || tokensToSync.length > 0) {
      // Check if we need to sync based on empty cache
      let hasCache = false;
      if (!forceRefresh) {
        const cachedCount = await db.get(
          `SELECT COUNT(*) as count FROM zones z
           JOIN tokens t ON z.token_id = t.id
           WHERE t.owner_user_id = ?
              OR EXISTS (SELECT 1 FROM shares s WHERE s.to_user_id = ? AND s.target_id = z.id AND s.share_type = 'domain')`,
          [session.userId, session.userId]
        );
        hasCache = cachedCount && cachedCount.count > 0;
      }

      if (forceRefresh || !hasCache) {
        for (const tokenRow of tokensToSync) {
          try {
            const { client } = await getCloudflareClient(tokenRow.id);
            const response = await client.zones.list();
            const zonesList = [];
            for await (const zone of response) {
              zonesList.push(zone);
            }

            // Sync cache for this token
            await db.run('DELETE FROM zones WHERE token_id = ?', [tokenRow.id]);
            for (const zone of zonesList) {
              await db.run(
                `INSERT OR REPLACE INTO zones 
                 (id, name, status, paused, type, development_mode, name_servers, original_name_servers, token_id, updated_at) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
                [
                  zone.id,
                  zone.name,
                  zone.status,
                  zone.paused ? 1 : 0,
                  zone.type || 'full',
                  zone.development_mode || 0,
                  JSON.stringify(zone.name_servers || []),
                  JSON.stringify(zone.original_name_servers || []),
                  tokenRow.id,
                ]
              );
            }
          } catch (err) {
            console.error(`Error syncing zones for token ${tokenRow.label}:`, err);
          }
        }
      }
    }

    // Query all accessible zones (owned + explicitly shared by domain + shared by token + shared by 'all')
    const accessibleZones = await db.all(
      `SELECT z.*, t.label as tokenLabel, 
              CASE WHEN t.owner_user_id = ? THEN 0 ELSE 1 END as is_shared,
              u.username as owner_username,
              (
                SELECT group_concat(s.permissions) FROM shares s
                WHERE s.to_user_id = ?
                AND (
                  (s.share_type = 'domain' AND s.target_id = z.id)
                  OR (s.share_type = 'token' AND s.target_id = t.id)
                  OR (s.share_type = 'all' AND s.from_user_id = t.owner_user_id)
                )
              ) as shared_permissions
       FROM zones z
       JOIN tokens t ON z.token_id = t.id
       JOIN users u ON t.owner_user_id = u.id
       WHERE t.owner_user_id = ?
          OR EXISTS (
            SELECT 1 FROM shares s
            WHERE s.to_user_id = ?
            AND (
              (s.share_type = 'domain' AND s.target_id = z.id)
              OR (s.share_type = 'token' AND s.target_id = t.id)
              OR (s.share_type = 'all' AND s.from_user_id = t.owner_user_id)
            )
          )
       ORDER BY z.name ASC`,
      [session.userId, session.userId, session.userId, session.userId]
    );

    const formattedZones = accessibleZones.map((z) => {
      let permissions: string[] = ['dns', 'cache', 'rules'];
      if (z.is_shared) {
        if (z.shared_permissions) {
          const rawPerms = z.shared_permissions.split(',');
          permissions = Array.from(new Set(rawPerms.map((p: string) => p.trim()).filter(Boolean)));
        } else {
          permissions = [];
        }
      }

      return {
        id: z.id,
        name: z.name,
        status: z.status,
        paused: !!z.paused,
        type: z.type,
        development_mode: z.development_mode,
        name_servers: JSON.parse(z.name_servers || '[]'),
        original_name_servers: JSON.parse(z.original_name_servers || '[]'),
        tokenId: z.token_id,
        tokenLabel: z.tokenLabel,
        isShared: !!z.is_shared,
        ownerUsername: z.owner_username,
        permissions,
      };
    });

    return NextResponse.json(formattedZones);
  } catch (error: any) {
    console.error('Error in zones GET:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch zones' },
      { status: error.status || 500 }
    );
  }
}
