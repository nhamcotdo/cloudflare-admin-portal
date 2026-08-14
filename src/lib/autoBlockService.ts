import { getDb } from './db';
import { decrypt } from './encryption';
import Cloudflare from 'cloudflare';
import crypto from 'crypto';

export interface AutoBlockSettings {
  zone_id: string;
  enabled: number; // 0 or 1
  action_mode: 'block' | 'managed_challenge' | 'js_challenge' | 'challenge';
  max_requests: number;
  max_percent: number;
  window_minutes: number;
  scan_interval_minutes: number;
  updated_at?: string;
}

export interface AutoBlockLog {
  id: string;
  zone_id: string;
  ip_address: string;
  requests_count: number;
  traffic_percent: number;
  action_taken: string;
  reason: string;
  rule_id: string;
  created_at: string;
}

export const DEFAULT_SETTINGS: Omit<AutoBlockSettings, 'zone_id'> = {
  enabled: 0,
  action_mode: 'block',
  max_requests: 200,
  max_percent: 15.0,
  window_minutes: 5,
  scan_interval_minutes: 5,
};

const WAF_RULE_NAME = 'Auto block IP';
const WAF_PHASE = 'http_request_firewall_custom';

/**
 * Helper to extract IP addresses from a Cloudflare WAF rule expression
 */
function extractIpsFromExpression(expression: string): Set<string> {
  const ips = new Set<string>();
  if (!expression) return ips;
  // Match IPv4 addresses
  const ipv4Regex = /\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b/g;
  const matches = expression.match(ipv4Regex);
  if (matches) {
    matches.forEach((ip) => ips.add(ip.trim()));
  }
  return ips;
}

/**
 * Retrieve Auto-Block settings for a zone
 */
export async function getAutoBlockSettings(zoneId: string): Promise<AutoBlockSettings> {
  const db = await getDb();
  const row = await db.get('SELECT * FROM auto_block_settings WHERE zone_id = ?', [zoneId]);
  if (!row) {
    return {
      zone_id: zoneId,
      ...DEFAULT_SETTINGS,
    };
  }
  return {
    zone_id: row.zone_id,
    enabled: Number(row.enabled || 0),
    action_mode: row.action_mode || 'block',
    max_requests: Number(row.max_requests || 200),
    max_percent: Number(row.max_percent || 15.0),
    window_minutes: Number(row.window_minutes || 5),
    scan_interval_minutes: Number(row.scan_interval_minutes || 5),
    updated_at: row.updated_at,
  };
}

/**
 * Save or update Auto-Block settings for a zone
 */
export async function saveAutoBlockSettings(
  zoneId: string,
  settings: Partial<AutoBlockSettings>
): Promise<AutoBlockSettings> {
  const db = await getDb();
  const existing = await getAutoBlockSettings(zoneId);

  const updated: AutoBlockSettings = {
    ...existing,
    ...settings,
    zone_id: zoneId,
  };

  await db.run(
    `INSERT INTO auto_block_settings (
      zone_id, enabled, action_mode, max_requests, max_percent, window_minutes, scan_interval_minutes, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(zone_id) DO UPDATE SET
      enabled = excluded.enabled,
      action_mode = excluded.action_mode,
      max_requests = excluded.max_requests,
      max_percent = excluded.max_percent,
      window_minutes = excluded.window_minutes,
      scan_interval_minutes = excluded.scan_interval_minutes,
      updated_at = CURRENT_TIMESTAMP`,
    [
      updated.zone_id,
      updated.enabled ? 1 : 0,
      updated.action_mode,
      updated.max_requests,
      updated.max_percent,
      updated.window_minutes,
      updated.scan_interval_minutes,
    ]
  );

  return updated;
}

/**
 * Fetch recent Auto-Block audit logs for a zone
 */
export async function getAutoBlockLogs(zoneId: string, limit = 50): Promise<AutoBlockLog[]> {
  const db = await getDb();
  const rows = await db.all(
    'SELECT * FROM auto_block_logs WHERE zone_id = ? ORDER BY created_at DESC LIMIT ?',
    [zoneId, limit]
  );
  return rows || [];
}

/**
 * Get WAF Custom Ruleset (phase http_request_firewall_custom)
 */
async function getWafCustomRuleset(client: any, zoneId: string) {
  try {
    const rulesets = await client.rulesets.list({ zone_id: zoneId });
    for await (const r of rulesets) {
      if (r.phase === WAF_PHASE && r.kind === 'zone') {
        return await client.rulesets.get(r.id, { zone_id: zoneId });
      }
    }
  } catch (err) {
    console.warn('Could not fetch WAF custom ruleset:', err);
  }
  return null;
}



/**
 * Get Cloudflare client for a zone directly from DB without requiring a user session
 */
export async function getCloudflareClientForZone(zoneId: string) {
  const db = await getDb();
  const tokenRow = await db.get(
    `SELECT t.id, t.token, z.name as zone_name FROM tokens t
     JOIN zones z ON t.id = z.token_id
     WHERE z.id = ? LIMIT 1`,
    [zoneId]
  );
  if (!tokenRow) {
    throw new Error(`No Cloudflare API token found for zone ID ${zoneId}`);
  }
  const decryptedToken = decrypt(tokenRow.token);
  const client = new Cloudflare({ apiToken: decryptedToken });
  return { client, decryptedToken, zoneName: tokenRow.zone_name };
}

/**
 * Execute Auto-Block check for a specific zone using Security WAF Custom Rules
 */
export async function runAutoBlockCheck(zoneId: string, manualUser?: string) {
  const settings = await getAutoBlockSettings(zoneId);
  const { client, decryptedToken, zoneName } = await getCloudflareClientForZone(zoneId);

  const nowMs = Date.now();
  const windowMs = settings.window_minutes * 60 * 1000;
  const datetimeGeq = new Date(nowMs - windowMs).toISOString();
  const datetimeLeq = new Date(nowMs).toISOString();

  // 1. Fetch Top IPs for the zone during time window via Cloudflare GraphQL
  const ipQuery = `
    query TopIPsCheck($zoneTag: String, $filter: HttpRequestsAdaptiveGroupsFilter_InputObject) {
      viewer {
        zones(filter: { zoneTag: $zoneTag }) {
          httpRequestsAdaptiveGroups(limit: 50, filter: $filter, orderBy: [count_DESC]) {
            count
            dimensions {
              clientIP
            }
          }
        }
      }
    }
  `;

  const filterObj = {
    datetime_geq: datetimeGeq,
    datetime_leq: datetimeLeq,
  };

  const ipRes = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${decryptedToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: ipQuery,
      variables: {
        zoneTag: zoneId,
        filter: filterObj,
      },
    }),
  });

  const ipJson = await ipRes.json();
  const ipList: Array<{ count: number; dimensions?: { clientIP?: string } }> =
    ipJson.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups || [];

  const totalWindowRequests = ipList.reduce((acc, curr) => acc + (curr.count || 0), 0);

  // 2. Fetch WAF Custom Ruleset (phase http_request_firewall_custom)
  const ruleset = await getWafCustomRuleset(client, zoneId);
  const currentRules: any[] = ruleset ? ruleset.rules || [] : [];

  // Look for existing rule named "Auto block IP"
  const existingRuleIndex = currentRules.findIndex(
    (r) => r.description && r.description.trim().toLowerCase() === WAF_RULE_NAME.toLowerCase()
  );

  const existingBlockedIpsSet = new Set<string>();

  if (existingRuleIndex !== -1) {
    const existingRule = currentRules[existingRuleIndex];
    const parsedIps = extractIpsFromExpression(existingRule.expression || '');
    parsedIps.forEach((ip) => existingBlockedIpsSet.add(ip));
  }

  const newlyBlockedIpsList: Array<{
    ip: string;
    requests: number;
    percent: number;
    reason: string;
  }> = [];

  const db = await getDb();

  // 3. Evaluate each IP against thresholds
  for (const item of ipList) {
    const ip = item.dimensions?.clientIP?.trim();
    const count = item.count || 0;
    if (!ip || ip === '0.0.0.0' || count <= 0) continue;

    // Check if IP is already in existing "Auto block IP" WAF rule expression
    if (existingBlockedIpsSet.has(ip)) continue;

    const percent = totalWindowRequests > 0 ? (count / totalWindowRequests) * 100 : 0;

    let isAbnormal = false;
    const reasons: string[] = [];

    if (settings.max_requests > 0 && count >= settings.max_requests) {
      isAbnormal = true;
      reasons.push(`Exceeded max requests threshold (${count} >= ${settings.max_requests})`);
    }

    if (settings.max_percent > 0 && percent >= settings.max_percent) {
      isAbnormal = true;
      reasons.push(`Exceeded traffic share threshold (${percent.toFixed(1)}% >= ${settings.max_percent}%)`);
    }

    if (isAbnormal) {
      const reasonText = reasons.join(' & ');
      existingBlockedIpsSet.add(ip);
      newlyBlockedIpsList.push({
        ip,
        requests: count,
        percent,
        reason: reasonText,
      });
    }
  }

  // 4. Update or Create WAF Custom Rule if new IPs were flagged
  const blockedResults: Array<{
    ip: string;
    requests: number;
    percent: number;
    reason: string;
    ruleId: string;
  }> = [];

  if (newlyBlockedIpsList.length > 0) {
    const allIpsArray = Array.from(existingBlockedIpsSet);
    const ipListStr = allIpsArray.map((ip) => `"${ip}"`).join(' ');
    const newExpression = `ip.src in {${ipListStr}}`;

    const updatedRules = [...currentRules];

    if (existingRuleIndex !== -1) {
      const existingRule = updatedRules[existingRuleIndex];
      updatedRules[existingRuleIndex] = {
        ...existingRule,
        expression: newExpression,
        action: settings.action_mode || 'block',
        enabled: true,
        description: WAF_RULE_NAME,
      };
    } else {
      updatedRules.push({
        expression: newExpression,
        action: settings.action_mode || 'block',
        enabled: true,
        description: WAF_RULE_NAME,
      });
    }

    // Clean rules array before sending to Cloudflare API (remove read-only properties)
    const cleanRules = updatedRules.map((r) => {
      const { id, version, last_updated, ref, ...cleanRule } = r as any;
      return cleanRule;
    });

    let deployedRulesetResult: any;
    if (ruleset) {
      deployedRulesetResult = await client.rulesets.update(ruleset.id, {
        zone_id: zoneId,
        rules: cleanRules,
      });
    } else {
      deployedRulesetResult = await client.rulesets.create({
        zone_id: zoneId,
        name: 'WAF Custom Rules',
        description: 'Zone WAF custom firewall rules',
        kind: 'zone',
        phase: WAF_PHASE,
        rules: cleanRules,
      });
    }

    const ruleId =
      deployedRulesetResult?.id || ruleset?.id || 'waf-auto-block-rule';

    // Insert audit log entries for newly blocked IPs
    for (const item of newlyBlockedIpsList) {
      const logId = crypto.randomUUID();
      await db.run(
        `INSERT INTO auto_block_logs (
          id, zone_id, ip_address, requests_count, traffic_percent, action_taken, reason, rule_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        [
          logId,
          zoneId,
          item.ip,
          item.requests,
          item.percent,
          settings.action_mode || 'block',
          item.reason,
          ruleId,
        ]
      );

      blockedResults.push({
        ip: item.ip,
        requests: item.requests,
        percent: item.percent,
        reason: item.reason,
        ruleId,
      });
    }
  }

  return {
    scanned: true,
    zoneId,
    totalWindowRequests,
    scannedIpsCount: ipList.length,
    blockedCount: blockedResults.length,
    blockedResults,
  };
}
