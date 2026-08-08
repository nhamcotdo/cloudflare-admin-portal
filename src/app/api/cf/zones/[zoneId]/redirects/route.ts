import { NextResponse } from 'next/server';
import { getCloudflareClient } from '@/lib/cfClient';
import { getSessionUser } from '@/lib/auth';

// Helper to find ruleset by phase
async function getRulesetByPhase(client: any, zoneId: string, phase: string) {
  const rulesets = await client.rulesets.list({ zone_id: zoneId });
  for await (const ruleset of rulesets) {
    if (ruleset.phase === phase && ruleset.kind === 'zone') {
      return await client.rulesets.get(ruleset.id, { zone_id: zoneId });
    }
  }
  return null;
}

// GET: Retrieve redirect rulesets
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
    const { client } = await getCloudflareClient(undefined, zoneId, 'rules');

    const redirectRuleset = await getRulesetByPhase(client, zoneId, 'http_request_dynamic_redirect');

    return NextResponse.json({
      redirectRuleset,
    });
  } catch (error: any) {
    if (error.status === 403 || error.message?.includes('authorized') || error.message?.includes('10000')) {
      return NextResponse.json(
        { redirectRuleset: null, error: 'Your Cloudflare API token does not have permission to access Redirect Rules (Rulesets).' },
        { status: 200 }
      );
    }
    console.error('Error fetching redirect ruleset:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch redirect ruleset' },
      { status: error.status || 500 }
    );
  }
}

// POST: Add, Edit, or Delete redirect rules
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
    const { action, ruleId, ruleData } = body;

    // action: 'add' | 'edit' | 'delete' | 'bulk_delete'
    if (!action) {
      return NextResponse.json({ error: 'action is required' }, { status: 400 });
    }

    const { client } = await getCloudflareClient(undefined, zoneId, 'rules');
    const phase = 'http_request_dynamic_redirect';
    
    // 1. Get the existing ruleset
    const ruleset = await getRulesetByPhase(client, zoneId, phase);
    const currentRules = ruleset ? ruleset.rules || [] : [];
    const updatedRules = [...currentRules];

    if (action === 'add') {
      if (!ruleData || !ruleData.expression || !ruleData.action_parameters) {
        return NextResponse.json({ error: 'ruleData with expression and action_parameters is required' }, { status: 400 });
      }
      
      const newRule: any = {
        expression: ruleData.expression,
        action: 'redirect',
        enabled: ruleData.enabled !== false,
        action_parameters: ruleData.action_parameters,
      };

      if (ruleData.description) {
        newRule.description = ruleData.description;
      }

      updatedRules.push(newRule);

    } else if (action === 'edit') {
      if (!ruleId) {
        return NextResponse.json({ error: 'ruleId is required for edit action' }, { status: 400 });
      }
      
      const ruleIndex = updatedRules.findIndex((r) => r.id === ruleId);
      if (ruleIndex === -1) {
        return NextResponse.json({ error: 'Rule not found' }, { status: 404 });
      }

      const existingRule = updatedRules[ruleIndex];
      const updatedRule = {
        ...existingRule,
        expression: ruleData.expression ?? existingRule.expression,
        action: 'redirect',
        enabled: ruleData.enabled ?? existingRule.enabled,
        description: ruleData.description ?? existingRule.description,
        action_parameters: ruleData.action_parameters ?? existingRule.action_parameters,
      };

      // Remove read-only fields
      delete (updatedRule as any).id;
      delete (updatedRule as any).version;
      delete (updatedRule as any).last_updated;
      delete (updatedRule as any).ref;

      updatedRules[ruleIndex] = updatedRule;

    } else if (action === 'delete' || action === 'bulk_delete') {
      let idsToDelete: string[] = [];
      if (Array.isArray(body.ruleIds)) {
        idsToDelete = body.ruleIds;
      } else if (ruleId) {
        idsToDelete = [ruleId];
      }

      if (idsToDelete.length === 0) {
        return NextResponse.json({ error: 'ruleId or ruleIds are required for delete action' }, { status: 400 });
      }

      const newRules = updatedRules.filter((r) => !idsToDelete.includes(r.id));
      updatedRules.length = 0;
      updatedRules.push(...newRules);
      
    } else if (action === 'reorder') {
      if (!ruleData || !Array.isArray(ruleData.ruleIds)) {
        return NextResponse.json({ error: 'ruleData.ruleIds array is required for reorder' }, { status: 400 });
      }
      const reorderedRules = ruleData.ruleIds.map((id: string) => currentRules.find((r: any) => r.id === id)).filter(Boolean);
      const missingRules = currentRules.filter((r: any) => !ruleData.ruleIds.includes(r.id));
      updatedRules.length = 0;
      updatedRules.push(...reorderedRules, ...missingRules);

    } else {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }

    // 2. Deploy changes
    let result;
    if (ruleset) {
      // Clean cleanRules array for Cloudflare ruleset update
      const cleanRules = updatedRules.map((r) => {
        const { id, version, last_updated, ref, ...cleanRule } = r as any;
        return cleanRule;
      });

      result = await client.rulesets.update(ruleset.id, {
        zone_id: zoneId,
        rules: cleanRules,
      });
    } else {
      // Create ruleset if none exists
      result = await client.rulesets.create({
        zone_id: zoneId,
        name: 'default',
        description: 'Zone redirect rules',
        kind: 'zone',
        phase: phase,
        rules: updatedRules,
      });
    }

    return NextResponse.json({ success: true, result });
  } catch (error: any) {
    console.error('Error modifying redirect ruleset:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to modify redirect rules' },
      { status: error.status || 500 }
    );
  }
}
