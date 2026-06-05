import { NextResponse } from 'next/server';
import Cloudflare from 'cloudflare';
import { getCloudflareClient } from '@/lib/cfClient';
import { getSessionUser } from '@/lib/auth';

// GET: Verify the currently active token for the logged-in user
export async function GET() {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { client } = await getCloudflareClient(undefined, undefined);
    const result = await client.user.tokens.verify();
    
    return NextResponse.json({
      valid: true,
      status: result.status,
      id: result.id,
      expires_on: result.expires_on,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        valid: false,
        error: error.message || 'Token verification failed',
      },
      { status: error.status === 401 ? 401 : 500 }
    );
  }
}

// POST: Verify a new token before adding it to the database
export async function POST(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { token } = await request.json();
    
    if (!token) {
      return NextResponse.json({ error: 'Token is required' }, { status: 400 });
    }
    
    const client = new Cloudflare({ apiToken: token });
    const result = await client.user.tokens.verify();
    
    return NextResponse.json({
      valid: true,
      status: result.status,
      id: result.id,
      expires_on: result.expires_on,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        valid: false,
        error: error.message || 'Token verification failed',
      },
      { status: 400 }
    );
  }
}
