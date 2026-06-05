import { NextResponse } from 'next/server';
import { getCloudflareClient } from '@/lib/cfClient';
import { getDb } from '@/lib/db';

// GET: List all domains (zones) from all configured API tokens or a specific tokenId
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const tokenIdParam = searchParams.get('tokenId') || undefined;
    const forceRefresh = searchParams.get('refresh') === 'true';

    const db = await getDb();

    // 1. Get targets
    let targetTokens: { id: string; label: string }[] = [];
    if (tokenIdParam) {
      const token = await db.get('SELECT id, label FROM tokens WHERE id = ?', [tokenIdParam]);
      if (token) targetTokens.push(token);
    } else {
      targetTokens = await db.all('SELECT id, label FROM tokens');
    }

    if (targetTokens.length === 0) {
      return NextResponse.json([]);
    }

    const allZonesList: any[] = [];

    for (const tokenRow of targetTokens) {
      const tokenId = tokenRow.id;

      // Check cache first if not forcing a refresh
      if (!forceRefresh) {
        const cachedZones = await db.all(
          'SELECT * FROM zones WHERE token_id = ? ORDER BY name ASC',
          [tokenId]
        );

        if (cachedZones && cachedZones.length > 0) {
          const formattedZones = cachedZones.map((z) => ({
            id: z.id,
            name: z.name,
            status: z.status,
            paused: !!z.paused,
            type: z.type,
            development_mode: z.development_mode,
            name_servers: JSON.parse(z.name_servers || '[]'),
            original_name_servers: JSON.parse(z.original_name_servers || '[]'),
            tokenId: tokenId,
            tokenLabel: tokenRow.label,
          }));
          allZonesList.push(...formattedZones);
          continue; // Load next token's cache
        }
      }

      // Fetch fresh zones from Cloudflare API
      try {
        const { client } = await getCloudflareClient(tokenId);
        const zonesList = [];
        const response = await client.zones.list();
        for await (const zone of response) {
          zonesList.push({
            id: zone.id,
            name: zone.name,
            status: zone.status,
            paused: !!zone.paused,
            type: zone.type || 'full',
            development_mode: zone.development_mode || 0,
            name_servers: zone.name_servers || [],
            original_name_servers: zone.original_name_servers || [],
            tokenId: tokenId,
            tokenLabel: tokenRow.label,
          });
        }

        // Cache update in SQLite
        await db.run('DELETE FROM zones WHERE token_id = ?', [tokenId]);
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
              zone.type,
              zone.development_mode,
              JSON.stringify(zone.name_servers),
              JSON.stringify(zone.original_name_servers),
              tokenId,
            ]
          );
        }

        allZonesList.push(...zonesList);
      } catch (err: any) {
        console.error(`Error fetching zones for token ${tokenRow.label}:`, err);
        // Skip this token's zones rather than failing the whole dashboard load
      }
    }

    return NextResponse.json(allZonesList);
  } catch (error: any) {
    console.error('Error fetching/caching zones:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch zones' },
      { status: error.status || 500 }
    );
  }
}
