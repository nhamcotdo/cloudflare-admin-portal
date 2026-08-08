import { NextResponse } from 'next/server';
import { getCloudflareClient } from '@/lib/cfClient';
import { getSessionUser } from '@/lib/auth';

// GET: Retrieve traffic analytics for the specified timeRange (30m, 24h, 7d, 30d)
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
    const timeRange = searchParams.get('timeRange') || '24h';

    const { decryptedToken } = await getCloudflareClient(undefined, zoneId, 'cache');
    
    // Configure settings based on the timeRange
    let datasetName = 'httpRequests1hGroups';
    let limit = 24;
    let timeAgoMs = 24 * 60 * 60 * 1000;
    let dimensionField = 'datetime';
    
    if (timeRange === '30m') {
      datasetName = 'httpRequests1mGroups';
      limit = 30;
      timeAgoMs = 30 * 60 * 1000;
      dimensionField = 'datetime';
    } else if (timeRange === '7d') {
      datasetName = 'httpRequests1dGroups';
      limit = 7;
      timeAgoMs = 7 * 24 * 60 * 60 * 1000;
      dimensionField = 'date';
    } else if (timeRange === '30d') {
      datasetName = 'httpRequests1dGroups';
      limit = 30;
      timeAgoMs = 30 * 24 * 60 * 60 * 1000;
      dimensionField = 'date';
    }

    const isDaily = datasetName === 'httpRequests1dGroups';
    const filterField = isDaily ? 'date_geq' : 'datetime_geq';
    const filterType = isDaily ? 'Date!' : 'Datetime!';
    const orderByField = isDaily ? 'date_ASC' : 'datetime_ASC';
    
    const filterVal = isDaily
      ? new Date(Date.now() - timeAgoMs).toISOString().split('T')[0]
      : new Date(Date.now() - timeAgoMs).toISOString().split('.')[0] + 'Z';

    // Parse filters parameter if present (supporting REST API format: { name, op, values })
    const rawFiltersParam = searchParams.get('filters');
    let parsedFilters: any[] = [];
    if (rawFiltersParam) {
      try {
        parsedFilters = JSON.parse(rawFiltersParam);
      } catch (e) {
        console.warn('Failed to parse filters parameter:', e);
      }
    }

    const filterParts: string[] = [`${filterField}: $filterVal`];

    function escapeGqlString(str: string): string {
      return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    }

    // Normalizer to convert any format into { name, op, values }
    function normalizeFilter(f: any): { name: string; op: string; values: string[] } | null {
      if (!f) return null;

      // 1. REST API format: { name, op, values }
      if (f.name && f.op && Array.isArray(f.values)) {
        return {
          name: String(f.name),
          op: String(f.op),
          values: f.values.map(String).filter(Boolean),
        };
      }

      // 2. Legacy format: { field, operator, value }
      if (f.field && f.value !== undefined && f.value !== null) {
        const valStr = String(f.value).trim();
        if (!valStr) return null;

        let name = f.field;
        if (f.field === 'host') name = 'clientRequestHTTPHost';
        if (f.field === 'path') name = 'clientRequestPath';
        if (f.field === 'country') name = 'clientCountryName';
        if (f.field === 'statusCode') name = 'edgeResponseStatus';
        if (f.field === 'method') name = 'clientRequestHTTPMethodName';
        if (f.field === 'protocol') name = 'clientRequestHTTPProtocol';
        if (f.field === 'ipVersion') name = 'clientIPVersion';

        let op = 'eq';
        if (f.operator === 'does_not_equal' || f.operator === 'neq') op = 'neq';
        if (f.operator === 'in') op = 'in';
        if (f.operator === 'not_in') op = 'not_in';
        if (f.operator === 'starts_with') op = 'starts_with';

        const values = op === 'in' || op === 'not_in'
          ? valStr.split(',').map(s => s.trim()).filter(Boolean)
          : [valStr];

        return { name, op, values };
      }

      return null;
    }

    if (Array.isArray(parsedFilters)) {
      for (const item of parsedFilters) {
        const filter = normalizeFilter(item);
        if (!filter || filter.values.length === 0) continue;

        const { name, op, values } = filter;
        const firstVal = values[0];
        const escapedVal = escapeGqlString(firstVal);

        switch (name) {
          // Note: clientIP, clientRequestPath, and userAgent are NOT valid filter arguments for httpRequests1hGroups / httpRequests1dGroups.
          // They are safely handled in httpRequestsAdaptiveGroups for breakdown cards.

          case 'clientIPVersion':
          case 'ipVersion':
            const versionNum = parseInt(firstVal, 10);
            if (versionNum === 4 || versionNum === 6) {
              filterParts.push(`clientIPVersion: ${versionNum}`);
            }
            break;

          case 'clientRequestHTTPHost':
          case 'host':
            if (op === 'neq') {
              filterParts.push(`clientRequestHTTPHost_neq: "${escapedVal}"`);
            } else if (op === 'in') {
              const list = values.map(s => `"${escapeGqlString(s)}"`).join(', ');
              filterParts.push(`clientRequestHTTPHost_in: [${list}]`);
            } else {
              filterParts.push(`clientRequestHTTPHost: "${escapedVal}"`);
            }
            break;

          case 'clientCountryName':
          case 'country':
            if (op === 'neq') {
              filterParts.push(`clientCountryName_neq: "${escapedVal.toUpperCase()}"`);
            } else if (op === 'in') {
              const list = values.map(s => `"${escapeGqlString(s.toUpperCase())}"`).join(', ');
              filterParts.push(`clientCountryName_in: [${list}]`);
            } else {
              filterParts.push(`clientCountryName: "${escapedVal.toUpperCase()}"`);
            }
            break;

          case 'edgeResponseStatus':
          case 'statusCode':
            const statusNum = parseInt(firstVal, 10);
            if (!isNaN(statusNum)) {
              if (op === 'neq') {
                filterParts.push(`edgeResponseStatus_neq: ${statusNum}`);
              } else if (op === 'in') {
                const list = values.map(s => parseInt(s, 10)).filter(n => !isNaN(n)).join(', ');
                filterParts.push(`edgeResponseStatus_in: [${list}]`);
              } else {
                filterParts.push(`edgeResponseStatus: ${statusNum}`);
              }
            }
            break;

          case 'clientRequestHTTPMethodName':
          case 'method':
            if (op === 'neq') {
              filterParts.push(`clientRequestHTTPMethodName_neq: "${escapedVal.toUpperCase()}"`);
            } else {
              filterParts.push(`clientRequestHTTPMethodName: "${escapedVal.toUpperCase()}"`);
            }
            break;

          case 'clientRequestHTTPProtocol':
          case 'protocol':
            if (op === 'neq') {
              filterParts.push(`clientRequestHTTPProtocol_neq: "${escapedVal}"`);
            } else {
              filterParts.push(`clientRequestHTTPProtocol: "${escapedVal}"`);
            }
            break;
        }
      }
    }

    const filterString = filterParts.join(', ');

    const query = `
      query GetTrafficAnalytics($zoneTag: String!, $filterVal: ${filterType}) {
        viewer {
          zones(filter: { zoneTag: $zoneTag }) {
            settings {
              httpRequests1mGroups { enabled }
              httpRequests1hGroups { enabled }
              httpRequests1dGroups { enabled }
            }
            ${datasetName}(
              limit: ${limit},
              filter: { ${filterString} },
              orderBy: [${orderByField}]
            ) {
              dimensions {
                ${dimensionField}
              }
              sum {
                requests
                bytes
                cachedRequests
                cachedBytes
                threats
              }
            }
          }
        }
      }
    `;

    const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${decryptedToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query,
        variables: {
          zoneTag: zoneId,
          filterVal,
        },
      }),
    });

    const result = await response.json();

    const graphqlErrors = result.errors || [];
    if (!response.ok || graphqlErrors.length > 0) {
      const errMsg = graphqlErrors[0]?.message || 'GraphQL query failed';
      if (errMsg.includes('does not have access to the path')) {
        if (timeRange === '30m') {
          throw new Error('Your Cloudflare plan level does not support minute-level analytics (30 Min). Please select 24 Hours, 7 Days, or 30 Days.');
        } else {
          throw new Error(`Your Cloudflare plan level does not support programmatic access to the selected dataset (${timeRange}).`);
        }
      }
      throw new Error(errMsg);
    }

    // Cloudflare httpRequestsAdaptiveGroups limits query time span to strictly <= 24 hours (1d).
    // We set span to 23 hours 55 minutes (23.9h) to guarantee datetime_leq - datetime_geq < 1d.
    const MAX_ADAPTIVE_SPAN_MS = 23 * 60 * 60 * 1000 + 55 * 60 * 1000; // 23h 55m
    const adaptiveTimeAgoMs = Math.min(timeAgoMs, MAX_ADAPTIVE_SPAN_MS);

    const adaptiveDatetimeGeq = new Date(Date.now() - adaptiveTimeAgoMs).toISOString();
    const adaptiveDatetimeLeq = new Date().toISOString();

    // Build filter object specifically for httpRequestsAdaptiveGroups
    const adaptiveFilterObj: any = {
      datetime_geq: adaptiveDatetimeGeq,
      datetime_leq: adaptiveDatetimeLeq,
    };

    if (Array.isArray(parsedFilters)) {
      for (const item of parsedFilters) {
        const filter = normalizeFilter(item);
        if (!filter || filter.values.length === 0) continue;
        const { name, op, values } = filter;
        const firstVal = values[0];

        if (name === 'clientIP') {
          if (op === 'neq') adaptiveFilterObj.clientIP_neq = firstVal;
          else if (op === 'in') adaptiveFilterObj.clientIP_in = values;
          else adaptiveFilterObj.clientIP = firstVal;
        } else if (name === 'clientRequestHTTPHost' || name === 'host') {
          if (op === 'neq') adaptiveFilterObj.clientRequestHTTPHost_neq = firstVal;
          else if (op === 'in') adaptiveFilterObj.clientRequestHTTPHost_in = values;
          else adaptiveFilterObj.clientRequestHTTPHost = firstVal;
        } else if (name === 'clientCountryName' || name === 'country') {
          if (op === 'neq') adaptiveFilterObj.clientCountryName_neq = firstVal.toUpperCase();
          else if (op === 'in') adaptiveFilterObj.clientCountryName_in = values.map(s => s.toUpperCase());
          else adaptiveFilterObj.clientCountryName = firstVal.toUpperCase();
        } else if (name === 'clientRequestPath' || name === 'path') {
          if (op === 'neq') adaptiveFilterObj.clientRequestPath_neq = firstVal;
          else if (op === 'starts_with') adaptiveFilterObj.clientRequestPath_startswith = firstVal;
          else if (op === 'in') adaptiveFilterObj.clientRequestPath_in = values;
          else adaptiveFilterObj.clientRequestPath = firstVal;
        }
      }
    }

    const zonesData = result.data?.viewer?.zones?.[0];
    let history: Array<{
      datetime: string;
      requests: number;
      bytes: number;
      cachedRequests: number;
      cachedBytes: number;
      threats: number;
    }> = [];

    const hasActiveFilters = Array.isArray(parsedFilters) && parsedFilters.length > 0;

    if (hasActiveFilters) {
      // Query httpRequestsAdaptiveGroups for filtered timeseries so main charts update with selected filters
      try {
        const filteredTsQuery = `
          query GetFilteredTs($zoneTag: String, $filter: HttpRequestsAdaptiveGroupsFilter_InputObject) {
            viewer {
              zones(filter: { zoneTag: $zoneTag }) {
                httpRequestsAdaptiveGroups(
                  limit: 100,
                  filter: $filter,
                  orderBy: [datetime_ASC]
                ) {
                  dimensions {
                    datetime
                  }
                  count
                  sum {
                    edgeResponseBytes
                  }
                }
              }
            }
          }
        `;

        const tsRes = await fetch('https://api.cloudflare.com/client/v4/graphql', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${decryptedToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            query: filteredTsQuery,
            variables: {
              zoneTag: zoneId,
              filter: adaptiveFilterObj,
            },
          }),
        });

        const tsJson = await tsRes.json();
        const tsList = tsJson.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups;
        if (Array.isArray(tsList) && tsList.length > 0) {
          history = tsList.map((item: any) => ({
            datetime: item.dimensions?.datetime || '',
            requests: item.count || 0,
            bytes: item.sum?.edgeResponseBytes || 0,
            cachedRequests: 0,
            cachedBytes: 0,
            threats: 0,
          }));
        }
      } catch (tsErr) {
        console.warn('Filtered timeseries query failed, falling back to standard timeseries:', tsErr);
      }
    }

    if (history.length === 0) {
      const rawHistory = zonesData?.[datasetName] || [];
      history = rawHistory.map((item: any) => ({
        datetime: item.dimensions?.[dimensionField] || '',
        requests: item.sum?.requests || 0,
        bytes: item.sum?.bytes || 0,
        cachedRequests: item.sum?.cachedRequests || 0,
        cachedBytes: item.sum?.cachedBytes || 0,
        threats: item.sum?.threats || 0,
      }));
    }

    // Calculate overall totals
    let totalRequests = 0;
    let totalBytes = 0;
    let totalCachedRequests = 0;
    let totalCachedBytes = 0;
    let totalThreats = 0;

    history.forEach((h: any) => {
      totalRequests += h.requests;
      totalBytes += h.bytes;
      totalCachedRequests += h.cachedRequests;
      totalCachedBytes += h.cachedBytes;
      totalThreats += h.threats;
    });

    // Calculate percentage cache ratios
    const requestCacheRatio = totalRequests > 0 ? (totalCachedRequests / totalRequests) * 100 : 0;
    const bytesCacheRatio = totalBytes > 0 ? (totalCachedBytes / totalBytes) * 100 : 0;

    // Helper to aggregate breakdown dimensions across time periods
    function aggregateTopDimension(
      rawList: any[],
      dimensionName: string,
      limitCount = 5
    ): Array<{ name: string; requests: number }> {
      if (!Array.isArray(rawList)) return [];
      const map = new Map<string, number>();

      for (const item of rawList) {
        const rawVal = item.dimensions?.[dimensionName];
        if (rawVal === undefined || rawVal === null) continue;
        const name = String(rawVal).trim();
        if (!name || name === 'Unknown') continue;
        const reqs = item.sum?.requests || item.count || 0;
        map.set(name, (map.get(name) || 0) + reqs);
      }

      return Array.from(map.entries())
        .map(([name, requests]) => ({ name, requests }))
        .filter((item) => item.requests > 0)
        .sort((a, b) => b.requests - a.requests)
        .slice(0, limitCount);
    }

    // Fetch Top Traffic Breakdowns (Isolated independent queries)
    let topBreakdowns: {
      clientIPs: Array<{ name: string; requests: number }>;
      hosts: Array<{ name: string; requests: number }>;
      paths: Array<{ name: string; requests: number }>;
      countries: Array<{ name: string; requests: number }>;
      statusCodes: Array<{ name: string; requests: number }>;
    } = {
      clientIPs: [],
      hosts: [],
      paths: [],
      countries: [],
      statusCodes: [],
    };

    // 1. Fetch Top Source IPs (httpRequestsAdaptiveGroups -> firewallEventsAdaptiveGroups)
    try {
      const ipQuery = `
        query TopIPs($zoneTag: String, $filter: HttpRequestsAdaptiveGroupsFilter_InputObject) {
          viewer {
            zones(filter: { zoneTag: $zoneTag }) {
              httpRequestsAdaptiveGroups(limit: 20, filter: $filter, orderBy: [count_DESC]) {
                count
                dimensions {
                  clientIP
                }
              }
            }
          }
        }
      `;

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
            filter: adaptiveFilterObj,
          },
        }),
      });

      const ipJson = await ipRes.json();
      if (ipJson.errors?.length > 0) {
        console.warn('IP query error:', ipJson.errors[0]?.message);
      }
      const ipList = ipJson.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups;
      if (Array.isArray(ipList) && ipList.length > 0) {
        topBreakdowns.clientIPs = ipList
          .map((item: any) => ({
            name: item.dimensions?.clientIP || '',
            requests: item.count || 0,
          }))
          .filter((item: any) => item.name && item.name !== '0.0.0.0' && item.requests > 0)
          .slice(0, 5);
      }
    } catch (ipErr) {
      console.warn('Adaptive IP query failed:', ipErr);
    }

    // Fallback: firewallEventsAdaptiveGroups for Top IPs if httpRequestsAdaptiveGroups is empty
    if (topBreakdowns.clientIPs.length === 0) {
      try {
        const fwIpQuery = `
          query GetTopFwIPs($zoneTag: String!, $datetimeGeq: Datetime!) {
            viewer {
              zones(filter: { zoneTag: $zoneTag }) {
                firewallEventsAdaptiveGroups(
                  limit: 15,
                  filter: { datetime_geq: $datetimeGeq },
                  orderBy: [count_DESC]
                ) {
                  dimensions { clientIP }
                  count
                }
              }
            }
          }
        `;
        const fwIpRes = await fetch('https://api.cloudflare.com/client/v4/graphql', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${decryptedToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            query: fwIpQuery,
            variables: { zoneTag: zoneId, datetimeGeq: adaptiveDatetimeGeq },
          }),
        });
        const fwIpJson = await fwIpRes.json();
        const fwIpList = fwIpJson.data?.viewer?.zones?.[0]?.firewallEventsAdaptiveGroups;
        if (Array.isArray(fwIpList) && fwIpList.length > 0) {
          topBreakdowns.clientIPs = fwIpList
            .map((item: any) => ({
              name: item.dimensions?.clientIP || '',
              requests: item.count || 0,
            }))
            .filter((item: any) => item.name && item.requests > 0)
            .slice(0, 5);
        }
      } catch (eFw) {
        console.warn('Firewall IP query failed:', eFw);
      }
    }

    // 2. Fetch Top Request Paths (httpRequestsAdaptiveGroups)
    try {
      const pathQuery = `
        query TopPaths($zoneTag: String, $filter: HttpRequestsAdaptiveGroupsFilter_InputObject) {
          viewer {
            zones(filter: { zoneTag: $zoneTag }) {
              httpRequestsAdaptiveGroups(limit: 20, filter: $filter, orderBy: [count_DESC]) {
                count
                dimensions {
                  clientRequestPath
                }
              }
            }
          }
        }
      `;

      const pathRes = await fetch('https://api.cloudflare.com/client/v4/graphql', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${decryptedToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: pathQuery,
          variables: {
            zoneTag: zoneId,
            filter: adaptiveFilterObj,
          },
        }),
      });

      const pathJson = await pathRes.json();
      if (pathJson.errors?.length > 0) {
        console.warn('Path query error:', pathJson.errors[0]?.message);
      }
      const pathList = pathJson.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups;
      if (Array.isArray(pathList) && pathList.length > 0) {
        topBreakdowns.paths = pathList
          .map((item: any) => ({
            name: item.dimensions?.clientRequestPath || '',
            requests: item.count || 0,
          }))
          .filter((item: any) => item.name && item.requests > 0)
          .slice(0, 5);
      }
    } catch (pathErr) {
      console.warn('Path breakdown query failed:', pathErr);
    }

    // 3. Fetch Top Countries (httpRequestsAdaptiveGroups)
    try {
      const countryQuery = `
        query TopCountries($zoneTag: String, $filter: HttpRequestsAdaptiveGroupsFilter_InputObject) {
          viewer {
            zones(filter: { zoneTag: $zoneTag }) {
              httpRequestsAdaptiveGroups(limit: 20, filter: $filter, orderBy: [count_DESC]) {
                count
                dimensions {
                  clientCountryName
                }
              }
            }
          }
        }
      `;

      const countryRes = await fetch('https://api.cloudflare.com/client/v4/graphql', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${decryptedToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: countryQuery,
          variables: {
            zoneTag: zoneId,
            filter: adaptiveFilterObj,
          },
        }),
      });

      const countryJson = await countryRes.json();
      if (countryJson.errors?.length > 0) {
        console.warn('Country query error:', countryJson.errors[0]?.message);
      }
      const countryList = countryJson.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups;
      if (Array.isArray(countryList) && countryList.length > 0) {
        topBreakdowns.countries = countryList
          .map((item: any) => ({
            name: item.dimensions?.clientCountryName || '',
            requests: item.count || 0,
          }))
          .filter((item: any) => item.name && item.requests > 0)
          .slice(0, 5);
      }
    } catch (countryErr) {
      console.warn('Country breakdown query failed:', countryErr);
    }

    // 4. Fetch Top Hosts (httpRequestsAdaptiveGroups)
    try {
      const hostQuery = `
        query TopHosts($zoneTag: String, $filter: HttpRequestsAdaptiveGroupsFilter_InputObject) {
          viewer {
            zones(filter: { zoneTag: $zoneTag }) {
              httpRequestsAdaptiveGroups(limit: 20, filter: $filter, orderBy: [count_DESC]) {
                count
                dimensions {
                  clientRequestHTTPHost
                }
              }
            }
          }
        }
      `;

      const hostRes = await fetch('https://api.cloudflare.com/client/v4/graphql', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${decryptedToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: hostQuery,
          variables: {
            zoneTag: zoneId,
            filter: adaptiveFilterObj,
          },
        }),
      });

      const hostJson = await hostRes.json();
      if (hostJson.errors?.length > 0) {
        console.warn('Host query error:', hostJson.errors[0]?.message);
      }
      const hostList = hostJson.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups;
      if (Array.isArray(hostList) && hostList.length > 0) {
        topBreakdowns.hosts = hostList
          .map((item: any) => ({
            name: item.dimensions?.clientRequestHTTPHost || '',
            requests: item.count || 0,
          }))
          .filter((item: any) => item.name && item.requests > 0)
          .slice(0, 5);
      }
    } catch (hostErr) {
      console.warn('Host breakdown query failed:', hostErr);
    }

    // 5. Fetch Top Status Codes (httpRequestsAdaptiveGroups)
    try {
      const statusQuery = `
        query TopStatusCodes($zoneTag: String, $filter: HttpRequestsAdaptiveGroupsFilter_InputObject) {
          viewer {
            zones(filter: { zoneTag: $zoneTag }) {
              httpRequestsAdaptiveGroups(limit: 20, filter: $filter, orderBy: [count_DESC]) {
                count
                dimensions {
                  edgeResponseStatus
                }
              }
            }
          }
        }
      `;

      const statusRes = await fetch('https://api.cloudflare.com/client/v4/graphql', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${decryptedToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: statusQuery,
          variables: {
            zoneTag: zoneId,
            filter: adaptiveFilterObj,
          },
        }),
      });

      const statusJson = await statusRes.json();
      if (statusJson.errors?.length > 0) {
        console.warn('Status query error:', statusJson.errors[0]?.message);
      }
      const statusList = statusJson.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups;
      if (Array.isArray(statusList) && statusList.length > 0) {
        topBreakdowns.statusCodes = statusList
          .map((item: any) => ({
            name: String(item.dimensions?.edgeResponseStatus || ''),
            requests: item.count || 0,
          }))
          .filter((item: any) => item.name && item.requests > 0)
          .slice(0, 5);
      }
    } catch (statusErr) {
      console.warn('Status code breakdown query failed:', statusErr);
    }

    return NextResponse.json({
      summary: {
        totalRequests,
        totalBytes,
        totalCachedRequests,
        totalCachedBytes,
        totalThreats,
        requestCacheRatio: parseFloat(requestCacheRatio.toFixed(2)),
        bytesCacheRatio: parseFloat(bytesCacheRatio.toFixed(2)),
      },
      settings: {
        httpRequests1mGroups: zonesData?.settings?.httpRequests1mGroups?.enabled !== false,
        httpRequests1hGroups: zonesData?.settings?.httpRequests1hGroups?.enabled !== false,
        httpRequests1dGroups: zonesData?.settings?.httpRequests1dGroups?.enabled !== false,
      },
      history,
      topBreakdowns,
    });

  } catch (error: any) {
    console.error('Error fetching traffic analytics:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch traffic analytics' },
      { status: 500 }
    );
  }
}
