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
              filter: { ${filterField}: $filterVal },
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

    const zonesData = result.data?.viewer?.zones?.[0];
    const rawHistory = zonesData?.[datasetName] || [];

    // Map history to a clean structure
    const history = rawHistory.map((item: any) => ({
      datetime: item.dimensions?.[dimensionField] || '',
      requests: item.sum?.requests || 0,
      bytes: item.sum?.bytes || 0,
      cachedRequests: item.sum?.cachedRequests || 0,
      cachedBytes: item.sum?.cachedBytes || 0,
      threats: item.sum?.threats || 0,
    }));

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
    });

  } catch (error: any) {
    console.error('Error fetching traffic analytics:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch traffic analytics' },
      { status: 500 }
    );
  }
}
