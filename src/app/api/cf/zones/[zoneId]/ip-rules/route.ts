import { NextResponse } from 'next/server';
import { getActiveCloudflareClient } from '@/lib/cfClient';
import { getSessionUser } from '@/lib/auth';

// GET: List firewall access rules for a zone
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

    const rules = [];
    const response = await client.firewall.accessRules.list({ zone_id: zoneId });
    for await (const r of response) {
      rules.push(r);
    }

    return NextResponse.json(rules);
  } catch (error: any) {
    if (error.status === 403 || error.message?.includes('authorized') || error.message?.includes('10000')) {
      return NextResponse.json([], { status: 200 });
    }
    console.error('Error fetching firewall access rules:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch access rules' },
      { status: error.status || 500 }
    );
  }
}

// POST: Add or Delete a firewall access rule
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
    const { action, ruleId, mode, configuration, notes } = body;

    // action: 'add' | 'delete'
    if (!action) {
      return NextResponse.json({ error: 'action is required' }, { status: 400 });
    }

    const client = await getActiveCloudflareClient(zoneId, 'rules');

    let result;
    if (action === 'add') {
      if (!mode || !configuration) {
        return NextResponse.json({ error: 'mode and configuration are required' }, { status: 400 });
      }
      
      const payload: any = {
        zone_id: zoneId,
        mode,
        configuration,
      };

      if (notes) {
        payload.notes = notes;
      }

      result = await client.firewall.accessRules.create(payload);
    } else if (action === 'delete') {
      if (!ruleId) {
        return NextResponse.json({ error: 'ruleId is required' }, { status: 400 });
      }
      result = await client.firewall.accessRules.delete(ruleId, {
        zone_id: zoneId,
      });
    } else if (action === 'bulk_delete') {
      const ruleIds: string[] = Array.isArray(body.ruleIds) ? body.ruleIds : ruleId ? [ruleId] : [];
      if (ruleIds.length === 0) {
        return NextResponse.json({ error: 'ruleId or ruleIds array is required' }, { status: 400 });
      }

      const results = await Promise.allSettled(
        ruleIds.map((id) => client.firewall.accessRules.delete(id, { zone_id: zoneId }))
      );
      result = results.map((r) => (r.status === 'fulfilled' ? r.value : { error: r.reason?.message }));
    } else {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }

    return NextResponse.json({ success: true, result });
  } catch (error: any) {
    console.error('Error modifying firewall access rule:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to modify access rule' },
      { status: error.status || 500 }
    );
  }
}
