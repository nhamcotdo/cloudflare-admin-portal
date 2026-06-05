import { NextResponse } from 'next/server';
import { getActiveCloudflareClient } from '@/lib/cfClient';

// GET: Retrieve current cache settings (Development Mode status)
export async function GET(
  request: Request,
  { params }: { params: { zoneId: string } }
) {
  try {
    const { zoneId } = params;
    const client = await getActiveCloudflareClient();
    
    // Get development mode status
    const devModeResult = await client.zones.settings.get({
      zone_id: zoneId,
      setting_id: 'development_mode',
    });
    
    return NextResponse.json({
      development_mode: devModeResult,
    });
  } catch (error: any) {
    console.error('Error fetching cache settings:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch cache settings' },
      { status: error.status || 500 }
    );
  }
}

// POST: Perform cache actions (Purge Cache or Toggle Development Mode)
export async function POST(
  request: Request,
  { params }: { params: { zoneId: string } }
) {
  try {
    const { zoneId } = params;
    const body = await request.json();
    const { action } = body;
    
    if (!action) {
      return NextResponse.json({ error: 'action is required' }, { status: 400 });
    }
    
    const client = await getActiveCloudflareClient();
    
    if (action === 'purge') {
      const { purge_everything, files } = body;
      
      const purgeParams: any = {};
      if (purge_everything) {
        purgeParams.purge_everything = true;
      } else if (files && files.length > 0) {
        purgeParams.files = files;
      } else {
        return NextResponse.json(
          { error: 'Specify purge_everything: true or provide a files array' },
          { status: 400 }
        );
      }
      
      const result = await client.zones.purgeCache({
        zone_id: zoneId,
        ...purgeParams,
      });
      
      return NextResponse.json({ success: true, result });
      
    } else if (action === 'toggle_dev_mode') {
      const { value } = body; // 'on' or 'off'
      if (value !== 'on' && value !== 'off') {
        return NextResponse.json(
          { error: "value must be 'on' or 'off'" },
          { status: 400 }
        );
      }
      
      const result = await client.zones.settings.edit({
        zone_id: zoneId,
        setting_id: 'development_mode',
        value: value,
      });
      
      return NextResponse.json({ success: true, result });
      
    } else {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }
  } catch (error: any) {
    console.error('Error executing cache action:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to execute cache action' },
      { status: error.status || 500 }
    );
  }
}
