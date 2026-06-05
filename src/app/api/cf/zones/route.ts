import { NextResponse } from 'next/server';
import { getActiveCloudflareClient } from '@/lib/cfClient';

// GET: List all domains (zones) the active token has access to
export async function GET() {
  try {
    const client = await getActiveCloudflareClient();
    const zonesList = [];
    
    // Retrieve zones using the auto-paginating generator in Cloudflare SDK v4
    const response = await client.zones.list();
    for await (const zone of response) {
      zonesList.push({
        id: zone.id,
        name: zone.name,
        status: zone.status,
        paused: zone.paused,
        type: zone.type,
        development_mode: zone.development_mode,
        name_servers: zone.name_servers,
        original_name_servers: zone.original_name_servers,
        original_registrar: zone.original_registrar,
        created_on: zone.created_on,
        modified_on: zone.modified_on,
      });
    }
    
    return NextResponse.json(zonesList);
  } catch (error: any) {
    console.error('Error fetching zones:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch zones' },
      { status: error.status || 500 }
    );
  }
}
