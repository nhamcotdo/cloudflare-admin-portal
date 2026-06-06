import { NextResponse } from 'next/server';
import { getActiveCloudflareClient } from '@/lib/cfClient';
import { getSessionUser } from '@/lib/auth';

// GET: Retrieve zone settings (SSL, Always Use HTTPS, HSTS, Browser Cache TTL)
export async function GET(
  request: Request,
  { params }: { params: Promise<{ zoneId: string }> }
) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { zoneId } = await params;
    const client = await getActiveCloudflareClient(zoneId, 'cache');

    const [ssl, alwaysUseHttps, securityHeader, browserCacheTtl] = await Promise.all([
      client.zones.settings.get('ssl', { zone_id: zoneId }),
      client.zones.settings.get('always_use_https', { zone_id: zoneId }),
      client.zones.settings.get('security_header', { zone_id: zoneId }),
      client.zones.settings.get('browser_cache_ttl', { zone_id: zoneId }),
    ]);

    return NextResponse.json({
      ssl,
      always_use_https: alwaysUseHttps,
      security_header: securityHeader,
      browser_cache_ttl: browserCacheTtl,
    });
  } catch (error: any) {
    console.error('Error fetching zone settings:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch settings' },
      { status: error.status || 500 }
    );
  }
}

// POST: Modify zone settings
export async function POST(
  request: Request,
  { params }: { params: Promise<{ zoneId: string }> }
) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { zoneId } = await params;
    const body = await request.json();
    const { setting, value } = body;

    if (!setting) {
      return NextResponse.json({ error: 'setting is required' }, { status: 400 });
    }

    const client = await getActiveCloudflareClient(zoneId, 'cache');

    let result;
    if (setting === 'ssl' || setting === 'always_use_https' || setting === 'browser_cache_ttl') {
      result = await client.zones.settings.edit(setting as any, {
        zone_id: zoneId,
        value: value,
      });
    } else if (setting === 'security_header') {
      result = await client.zones.settings.edit('security_header', {
        zone_id: zoneId,
        value: value,
      });
    } else {
      return NextResponse.json({ error: 'Invalid setting name' }, { status: 400 });
    }

    return NextResponse.json({ success: true, result });
  } catch (error: any) {
    console.error('Error updating setting:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update setting' },
      { status: error.status || 500 }
    );
  }
}
