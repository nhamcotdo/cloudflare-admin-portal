import { getDb } from './db';
import { getCloudflareClient } from './cfClient';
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
 * Execute Auto-Block check for a specific zone
 */
export async function runAutoBlockCheck(zoneId: string, manualUser?: string) {
  const settings = await getAutoBlockSettings(zoneId);
  const { client, decryptedToken } = await getCloudflareClient(undefined, zoneId, 'rules');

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

  // Calculate total requests in this window across all top IPs
  const totalWindowRequests = ipList.reduce((acc, curr) => acc + (curr.count || 0), 0);

  // 2. Fetch existing Firewall Access Rules to prevent duplicate blocking
  const existingRules = new Set<string>();
  try {
    const listResponse = await client.firewall.accessRules.list({ zone_id: zoneId });
    for await (const rule of listResponse) {
      if (rule.configuration && rule.configuration.target === 'ip' && rule.configuration.value) {
        existingRules.add(rule.configuration.value.toLowerCase().trim());
      }
    }
  } catch (err) {
    console.warn('Could not list existing firewall rules for duplication check:', err);
  }

  const blockedResults: Array<{
    ip: string;
    requests: number;
    percent: number;
    reason: string;
    ruleId: string;
  }> = [];

  const db = await getDb();

  // 3. Evaluate each IP against thresholds
  for (const item of ipList) {
    const ip = item.dimensions?.clientIP?.trim();
    const count = item.count || 0;
    if (!ip || ip === '0.0.0.0' || count <= 0) continue;

    // Check if IP is already in existing Cloudflare access rules
    if (existingRules.has(ip.toLowerCase())) continue;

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
      const noteText = `[Auto-Block] ${reasonText} in ${settings.window_minutes}m${manualUser ? ` (Triggered by ${manualUser})` : ''}`;

      try {
        // Call Cloudflare API to insert Firewall Access Rule
        const createdRule: any = await client.firewall.accessRules.create({
          zone_id: zoneId,
          mode: settings.action_mode,
          configuration: {
            target: 'ip',
            value: ip,
          },
          notes: noteText,
        });

        const ruleId = createdRule?.id || createdRule?.result?.id || 'auto-rule';

        // Log entry to local database
        const logId = crypto.randomUUID();
        await db.run(
          `INSERT INTO auto_block_logs (
            id, zone_id, ip_address, requests_count, traffic_percent, action_taken, reason, rule_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
          [
            logId,
            zoneId,
            ip,
            count,
            percent,
            settings.action_mode,
            reasonText,
            ruleId,
          ]
        );

        existingRules.add(ip.toLowerCase());
        blockedResults.push({
          ip,
          requests: count,
          percent,
          reason: reasonText,
          ruleId,
        });
      } catch (createErr: any) {
        console.error(`Failed to auto-block IP ${ip}:`, createErr);
      }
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
