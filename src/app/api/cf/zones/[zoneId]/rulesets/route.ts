import { NextResponse } from 'next/server';
import { getCloudflareClient } from '@/lib/cfClient';
import { getSessionUser } from '@/lib/auth';

// Helper to find ruleset by phase
async function getRulesetByPhase(client: any, zoneId: string, phase: string) {
  const rulesets = await client.rulesets.list({ zone_id: zoneId });
  for await (const ruleset of rulesets) {
    if (ruleset.phase === phase && ruleset.kind === 'zone') {
      // Fetch details including rules
      return await client.rulesets.get(ruleset.id, { zone_id: zoneId });
    }
  }
  return null;
}

// GET: Fetch rulesets for Cache Rules and Security Custom Rules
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
    const { searchParams } = new URL(request.url);
    const tokenIdParam = searchParams.get('tokenId') || undefined;

    const { client } = await getCloudflareClient(tokenIdParam, zoneId, 'rules');

    const [cacheRuleset, securityRuleset] = await Promise.all([
      getRulesetByPhase(client, zoneId, 'http_request_cache_settings'),
      getRulesetByPhase(client, zoneId, 'http_request_firewall_custom'),
    ]);

    return NextResponse.json({
      cacheRuleset,
      securityRuleset,
    });
  } catch (error: any) {
    console.error('Error fetching rulesets:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch rulesets' },
      { status: error.status || 500 }
    );
  }
}

// POST: Add, Edit, or Delete rules within a phase ruleset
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
    const { phase, action, ruleId, ruleData, tokenId } = body;

    // phase: 'http_request_cache_settings' | 'http_request_firewall_custom'
    // action: 'add' | 'edit' | 'delete' | 'bulk_add'
    if (!phase || !action) {
      return NextResponse.json(
        { error: 'phase and action are required' },
        { status: 400 }
      );
    }

    const { client } = await getCloudflareClient(tokenId, zoneId, 'rules');
    
    // 1. Find the existing ruleset for this phase
    const ruleset = await getRulesetByPhase(client, zoneId, phase);
    const currentRules = ruleset ? ruleset.rules || [] : [];

    const updatedRules = [...currentRules];

    if (action === 'add') {
      if (!ruleData || !ruleData.expression || !ruleData.action) {
        return NextResponse.json({ error: 'ruleData with expression and action is required' }, { status: 400 });
      }
      
      const newRule: any = {
        expression: ruleData.expression,
        action: ruleData.action,
        enabled: ruleData.enabled !== false,
      };

      if (ruleData.description) {
        newRule.description = ruleData.description;
      }

      if (ruleData.action_parameters) {
        newRule.action_parameters = ruleData.action_parameters;
      }

      updatedRules.push(newRule);

    } else if (action === 'bulk_add') {
      if (!ruleData || !Array.isArray(ruleData.rules)) {
        return NextResponse.json({ error: 'ruleData.rules array is required for bulk_add' }, { status: 400 });
      }

      for (const r of ruleData.rules) {
        const newRule: any = {
          expression: r.expression,
          action: r.action,
          enabled: r.enabled !== false,
        };
        if (r.description) {
          newRule.description = r.description;
        }
        if (r.action_parameters) {
          newRule.action_parameters = r.action_parameters;
        }
        updatedRules.push(newRule);
      }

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
        action: ruleData.action ?? existingRule.action,
        enabled: ruleData.enabled ?? existingRule.enabled,
        description: ruleData.description ?? existingRule.description,
      };

      if (ruleData.action_parameters) {
        updatedRule.action_parameters = ruleData.action_parameters;
      }

      // Remove read-only fields returned by Cloudflare before updating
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

    // 2. Deploy the ruleset changes
    let result;
    if (ruleset) {
      // Clean up updatedRules array for Cloudflare ruleset update (API rejects ID/version fields inside the array)
      const cleanRules = updatedRules.map((r) => {
        const { id, version, last_updated, ref, ...cleanRule } = r as any;
        return cleanRule;
      });

      result = await client.rulesets.update(ruleset.id, {
        zone_id: zoneId,
        rules: cleanRules,
      });
    } else {
      // Create new ruleset if none exists
      const rulesetName = phase === 'http_request_cache_settings' ? 'Cache Rules' : 'WAF Custom Rules';
      const rulesetDesc = phase === 'http_request_cache_settings' ? 'Zone cache settings rules' : 'Zone WAF custom firewall rules';

      result = await client.rulesets.create({
        zone_id: zoneId,
        name: rulesetName,
        description: rulesetDesc,
        kind: 'zone',
        phase: phase,
        rules: updatedRules,
      });
    }

    return NextResponse.json({ success: true, result });
  } catch (error: any) {
    console.error('Error modifying ruleset:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to modify rules' },
      { status: error.status || 500 }
    );
  }
}
