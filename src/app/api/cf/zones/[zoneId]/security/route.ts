import { NextResponse } from 'next/server';
import { getActiveCloudflareClient } from '@/lib/cfClient';
import { getSessionUser } from '@/lib/auth';

// GET: Retrieve current security level (e.g. Under Attack Mode status)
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
    const client = await getActiveCloudflareClient(zoneId, 'rules');
    
    // Get security level status
    const securityLevelResult = await client.zones.settings.get('security_level', {
      zone_id: zoneId,
    });
    
    return NextResponse.json({
      security_level: securityLevelResult,
    });
  } catch (error: any) {
    console.error('Error fetching security settings:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch security settings' },
      { status: error.status || 500 }
    );
  }
}

// POST: Toggle security level (Toggle Under Attack Mode or other levels)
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
    const { value } = body; // 'under_attack', 'high', 'medium', 'low', 'essentially_off'
    
    if (!value) {
      return NextResponse.json({ error: 'value is required' }, { status: 400 });
    }

    const allowedValues = ['under_attack', 'high', 'medium', 'low', 'essentially_off'];
    if (!allowedValues.includes(value)) {
      return NextResponse.json(
        { error: `Invalid security level value. Must be one of: ${allowedValues.join(', ')}` },
        { status: 400 }
      );
    }
    
    const client = await getActiveCloudflareClient(zoneId, 'rules');
    
    const result = await client.zones.settings.edit('security_level', {
      zone_id: zoneId,
      value: value,
    });
    
    return NextResponse.json({ success: true, result });
  } catch (error: any) {
    console.error('Error updating security level:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update security level' },
      { status: error.status || 500 }
    );
  }
}
