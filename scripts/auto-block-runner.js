/* eslint-disable */
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// Load environment variables from .env.local or .env
function loadEnv() {
  const envPaths = [
    path.resolve(__dirname, '../.env.local'),
    path.resolve(__dirname, '../.env'),
  ];
  for (const envPath of envPaths) {
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      content.split('\n').forEach((line) => {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
          const [key, ...valParts] = trimmed.split('=');
          const val = valParts.join('=').trim().replace(/^["']|["']$/g, '');
          if (key && !process.env[key.trim()]) {
            process.env[key.trim()] = val;
          }
        }
      });
    }
  }
}
loadEnv();

const ALGORITHM = 'aes-256-gcm';
const WAF_RULE_NAME = 'Auto block IP';
const WAF_PHASE = 'http_request_firewall_custom';

/**
 * Decrypt token using AES-256-GCM matching src/lib/encryption.ts
 */
function decrypt(encryptedText) {
  try {
    const rawKey = process.env.ENCRYPTION_KEY || 'default-fallback-key-for-development-build-only-change-in-production';
    const ENCRYPTION_KEY = crypto.createHash('sha256').update(rawKey).digest();

    const parts = encryptedText.split(':');
    if (parts.length !== 3) {
      throw new Error('Invalid encrypted text format');
    }

    const [ivHex, encryptedHex, authTagHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');

    const decipher = crypto.createDecipheriv(ALGORITHM, ENCRYPTION_KEY, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch (error) {
    throw new Error(`Decryption failed: ${error.message}`);
  }
}

/**
 * Helper to extract IP addresses from a Cloudflare WAF rule expression
 */
function extractIpsFromExpression(expression) {
  const ips = new Set();
  if (!expression) return ips;
  const ipv4Regex = /\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b/g;
  const matches = expression.match(ipv4Regex);
  if (matches) {
    matches.forEach((ip) => ips.add(ip.trim()));
  }
  return ips;
}

/**
 * Fetch WAF Custom Ruleset (phase http_request_firewall_custom)
 */
async function fetchWafCustomRuleset(zoneId, apiToken) {
  const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/rulesets`, {
    headers: {
      'Authorization': `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
  });
  const json = await res.json();
  const rulesets = json.result || [];
  const target = rulesets.find((r) => r.phase === WAF_PHASE && r.kind === 'zone');
  if (!target) return null;

  const detailRes = await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/rulesets/${target.id}`, {
    headers: {
      'Authorization': `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
  });
  const detailJson = await detailRes.json();
  return detailJson.result || null;
}

/**
 * Deploy or Update WAF Custom Ruleset
 */
async function deployWafRuleset(zoneId, apiToken, rulesetId, rules) {
  const cleanRules = rules.map((r) => {
    const { id, version, last_updated, ref, ...cleanRule } = r;
    return cleanRule;
  });

  let url = `https://api.cloudflare.com/client/v4/zones/${zoneId}/rulesets`;
  let method = 'POST';
  let body = {
    name: 'WAF Custom Rules',
    description: 'Zone WAF custom firewall rules',
    kind: 'zone',
    phase: WAF_PHASE,
    rules: cleanRules,
  };

  if (rulesetId) {
    url = `https://api.cloudflare.com/client/v4/zones/${zoneId}/rulesets/${rulesetId}`;
    method = 'PUT';
    body = { rules: cleanRules };
  }

  const res = await fetch(url, {
    method,
    headers: {
      'Authorization': `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const json = await res.json();
  if (!res.ok || !json.success) {
    const err = json.errors?.[0]?.message || 'Failed to deploy ruleset';
    throw new Error(err);
  }
  return json.result;
}

async function processZone(db, zoneRow) {
  const {
    zone_id,
    zone_name,
    token_encrypted,
    action_mode,
    max_requests,
    max_percent,
    window_minutes,
  } = zoneRow;

  const apiToken = decrypt(token_encrypted);
  const nowMs = Date.now();
  const windowMs = (window_minutes || 5) * 60 * 1000;
  const datetimeGeq = new Date(nowMs - windowMs).toISOString();
  const datetimeLeq = new Date(nowMs).toISOString();

  // 1. Fetch Top IPs via GraphQL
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

  const gqlRes = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: ipQuery,
      variables: {
        zoneTag: zone_id,
        filter: {
          datetime_geq: datetimeGeq,
          datetime_leq: datetimeLeq,
        },
      },
    }),
  });

  const gqlJson = await gqlRes.json();
  const ipList = gqlJson.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups || [];
  const totalWindowRequests = ipList.reduce((acc, curr) => acc + (curr.count || 0), 0);

  // 2. Fetch WAF Custom Ruleset
  const ruleset = await fetchWafCustomRuleset(zone_id, apiToken);
  const currentRules = ruleset ? ruleset.rules || [] : [];
  const existingRuleIndex = currentRules.findIndex(
    (r) => r.description && r.description.trim().toLowerCase() === WAF_RULE_NAME.toLowerCase()
  );

  const existingBlockedIpsSet = new Set();
  if (existingRuleIndex !== -1) {
    const existingRule = currentRules[existingRuleIndex];
    const parsed = extractIpsFromExpression(existingRule.expression || '');
    parsed.forEach((ip) => existingBlockedIpsSet.add(ip));
  }

  const newlyBlockedIpsList = [];

  // 3. Evaluate Top IPs
  for (const item of ipList) {
    const ip = item.dimensions?.clientIP?.trim();
    const count = item.count || 0;
    if (!ip || ip === '0.0.0.0' || count <= 0) continue;
    if (existingBlockedIpsSet.has(ip)) continue;

    const percent = totalWindowRequests > 0 ? (count / totalWindowRequests) * 100 : 0;
    let isAbnormal = false;
    const reasons = [];

    if (max_requests > 0 && count >= max_requests) {
      isAbnormal = true;
      reasons.push(`Exceeded max requests threshold (${count} >= ${max_requests})`);
    }

    if (max_percent > 0 && percent >= max_percent) {
      isAbnormal = true;
      reasons.push(`Exceeded traffic share threshold (${percent.toFixed(1)}% >= ${max_percent}%)`);
    }

    if (isAbnormal) {
      const reasonText = reasons.join(' & ');
      existingBlockedIpsSet.add(ip);
      newlyBlockedIpsList.push({ ip, count, percent, reasonText });
    }
  }

  // 4. Update Rule if new IPs flagged
  if (newlyBlockedIpsList.length > 0) {
    const allIpsArray = Array.from(existingBlockedIpsSet);
    const ipListStr = allIpsArray.map((ip) => `"${ip}"`).join(' ');
    const newExpression = `ip.src in {${ipListStr}}`;

    const updatedRules = [...currentRules];
    const targetActionMode = action_mode || 'block';

    if (existingRuleIndex !== -1) {
      updatedRules[existingRuleIndex] = {
        ...updatedRules[existingRuleIndex],
        expression: newExpression,
        action: targetActionMode,
        enabled: true,
        description: WAF_RULE_NAME,
      };
    } else {
      updatedRules.push({
        expression: newExpression,
        action: targetActionMode,
        enabled: true,
        description: WAF_RULE_NAME,
      });
    }

    const deployedRuleset = await deployWafRuleset(
      zone_id,
      apiToken,
      ruleset ? ruleset.id : null,
      updatedRules
    );

    const ruleId = deployedRuleset?.id || ruleset?.id || 'waf-auto-block-rule';

    for (const item of newlyBlockedIpsList) {
      const logId = crypto.randomUUID();
      await db.run(
        `INSERT INTO auto_block_logs (
          id, zone_id, ip_address, requests_count, traffic_percent, action_taken, reason, rule_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        [
          logId,
          zone_id,
          item.ip,
          item.count,
          item.percent,
          targetActionMode,
          item.reasonText,
          ruleId,
        ]
      );
    }
  }

  console.log(
    `[${new Date().toISOString()}] [AutoBlockRunner] Domain: ${zone_name} (${zone_id}) -> Scanned ${ipList.length} Top IPs -> Blocked ${newlyBlockedIpsList.length} new IP(s)`
  );
}

async function main() {
  const dbPath = path.resolve(__dirname, '../cloudflare_admin.db');
  console.log(`[${new Date().toISOString()}] [AutoBlockRunner] Starting Auto-Block scan...`);

  try {
    const db = await open({
      filename: dbPath,
      driver: sqlite3.Database,
    });

    const activeZones = await db.all(
      `SELECT s.*, z.name as zone_name, t.token as token_encrypted
       FROM auto_block_settings s
       JOIN zones z ON s.zone_id = z.id
       JOIN tokens t ON z.token_id = t.id
       WHERE s.enabled = 1`
    );

    if (!Array.isArray(activeZones) || activeZones.length === 0) {
      console.log(`[${new Date().toISOString()}] [AutoBlockRunner] No active zones configured with Auto-Block enabled.`);
      process.exit(0);
    }

    console.log(`[${new Date().toISOString()}] [AutoBlockRunner] Found ${activeZones.length} active domain(s).`);

    for (const zoneRow of activeZones) {
      try {
        await processZone(db, zoneRow);
      } catch (err) {
        console.error(
          `[${new Date().toISOString()}] [AutoBlockRunner] Error processing zone ${zoneRow.zone_name} (${zoneRow.zone_id}):`,
          err.message || err
        );
      }
    }

    console.log(`[${new Date().toISOString()}] [AutoBlockRunner] Completed successfully.`);
    process.exit(0);
  } catch (error) {
    console.error(`[${new Date().toISOString()}] [AutoBlockRunner] Fatal script error:`, error);
    process.exit(1);
  }
}

main();
