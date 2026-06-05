import { NextResponse } from 'next/server';
import { getActiveCloudflareClient } from '@/lib/cfClient';
import { getSessionUser } from '@/lib/auth';

// GET: List all DNS records for a specific zone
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
    const client = await getActiveCloudflareClient(zoneId, 'dns');
    const records = [];
    
    // Auto-paginate DNS records
    const dnsRecords = await client.dns.records.list({ zone_id: zoneId });
    for await (const record of dnsRecords) {
      records.push({
        id: record.id,
        type: record.type,
        name: record.name,
        content: record.content,
        ttl: record.ttl,
        proxied: record.proxied,
        created_on: record.created_on,
        modified_on: record.modified_on,
      });
    }
    
    return NextResponse.json(records);
  } catch (error: any) {
    console.error('Error fetching DNS records:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch DNS records' },
      { status: error.status || 500 }
    );
  }
}

// POST: Create a new DNS record in the zone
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
    const { type, name, content, ttl, proxied } = body;
    
    if (!type || !name || !content) {
      return NextResponse.json(
        { error: 'type, name, and content are required' },
        { status: 400 }
      );
    }
    
    const client = await getActiveCloudflareClient(zoneId, 'dns');
    const record = await client.dns.records.create({
      zone_id: zoneId,
      type,
      name,
      content,
      ttl: ttl || 1, // 1 is default/automatic in Cloudflare
      proxied: !!proxied,
    });
    
    return NextResponse.json(record);
  } catch (error: any) {
    console.error('Error creating DNS record:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to create DNS record' },
      { status: error.status || 500 }
    );
  }
}

// PUT: Edit (patch) an existing DNS record
export async function PUT(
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
    const { id, type, name, content, ttl, proxied } = body;
    
    if (!id || !type || !name || !content) {
      return NextResponse.json(
        { error: 'id, type, name, and content are required' },
        { status: 400 }
      );
    }
    
    const client = await getActiveCloudflareClient(zoneId, 'dns');
    
    const record = await client.dns.records.edit(id, {
      zone_id: zoneId,
      type,
      name,
      content,
      ttl: ttl || 1,
      proxied: !!proxied,
    });
    
    return NextResponse.json(record);
  } catch (error: any) {
    console.error('Error updating DNS record:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update DNS record' },
      { status: error.status || 500 }
    );
  }
}

// DELETE: Delete a DNS record from the zone
export async function DELETE(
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
    const id = searchParams.get('id');
    
    if (!id) {
      return NextResponse.json(
        { error: 'id parameter is required' },
        { status: 400 }
      );
    }
    
    const client = await getActiveCloudflareClient(zoneId, 'dns');
    await client.dns.records.delete(id, {
      zone_id: zoneId,
    });
    
    return NextResponse.json({ success: true, message: 'DNS record deleted successfully' });
  } catch (error: any) {
    console.error('Error deleting DNS record:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete DNS record' },
      { status: error.status || 500 }
    );
  }
}
