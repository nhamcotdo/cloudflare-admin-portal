import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import {
  getAutoBlockSettings,
  saveAutoBlockSettings,
  getAutoBlockLogs,
  runAutoBlockCheck,
} from '@/lib/autoBlockService';

// GET: Fetch Auto-Block settings and recent logs for a zone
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
    const settings = await getAutoBlockSettings(zoneId);
    const logs = await getAutoBlockLogs(zoneId, 50);

    return NextResponse.json({
      settings,
      logs,
    });
  } catch (error: any) {
    console.error('Error fetching auto-block settings:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch auto-block settings' },
      { status: 500 }
    );
  }
}

// POST: Save Auto-Block settings OR trigger instant 'Scan & Block Now'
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
    const { action } = body;

    if (action === 'save_settings') {
      const updatedSettings = await saveAutoBlockSettings(zoneId, {
        enabled: body.enabled ? 1 : 0,
        action_mode: body.action_mode || 'block',
        max_requests: Number(body.max_requests) || 200,
        max_percent: Number(body.max_percent) || 15.0,
        window_minutes: Number(body.window_minutes) || 5,
        scan_interval_minutes: Number(body.scan_interval_minutes) || 5,
      });

      return NextResponse.json({
        success: true,
        settings: updatedSettings,
      });
    }

    if (action === 'scan_now') {
      const result = await runAutoBlockCheck(zoneId, session.username);
      const updatedLogs = await getAutoBlockLogs(zoneId, 50);

      return NextResponse.json({
        success: true,
        result,
        logs: updatedLogs,
      });
    }

    return NextResponse.json({ error: 'Invalid action parameter' }, { status: 400 });
  } catch (error: any) {
    console.error('Error processing auto-block request:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to process auto-block action' },
      { status: 500 }
    );
  }
}
