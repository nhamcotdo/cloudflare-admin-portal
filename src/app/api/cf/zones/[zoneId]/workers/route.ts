import { NextResponse } from 'next/server';
import { getActiveCloudflareClient } from '@/lib/cfClient';
import { getSessionUser } from '@/lib/auth';

// GET: List worker routes for a zone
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

    const routes = [];
    const response = await client.workers.routes.list({ zone_id: zoneId });
    for await (const r of response) {
      routes.push(r);
    }

    return NextResponse.json(routes);
  } catch (error: any) {
    console.error('Error fetching worker routes:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch worker routes' },
      { status: error.status || 500 }
    );
  }
}

// POST: Add or Delete a worker route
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
    const { action, routeId, pattern, script } = body;

    // action: 'add' | 'delete'
    if (!action) {
      return NextResponse.json({ error: 'action is required' }, { status: 400 });
    }

    const client = await getActiveCloudflareClient(zoneId, 'rules');

    let result;
    if (action === 'add') {
      if (!pattern) {
        return NextResponse.json({ error: 'pattern is required' }, { status: 400 });
      }
      result = await client.workers.routes.create({
        zone_id: zoneId,
        pattern,
        script: script || null,
      });
    } else if (action === 'delete') {
      if (!routeId) {
        return NextResponse.json({ error: 'routeId is required' }, { status: 400 });
      }
      result = await client.workers.routes.delete(routeId, {
        zone_id: zoneId,
      });
    } else {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }

    return NextResponse.json({ success: true, result });
  } catch (error: any) {
    console.error('Error modifying worker route:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to modify worker route' },
      { status: error.status || 500 }
    );
  }
}
