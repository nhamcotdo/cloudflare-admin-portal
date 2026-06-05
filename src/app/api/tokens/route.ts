import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { encrypt } from '@/lib/encryption';
import crypto from 'crypto';

// GET: Retrieve the list of all tokens (excluding raw decrypted values)
export async function GET() {
  try {
    const db = await getDb();
    const tokens = await db.all(
      'SELECT id, label, is_active, created_at FROM tokens ORDER BY created_at DESC'
    );
    
    // Convert is_active number to boolean
    const formattedTokens = tokens.map((t) => ({
      ...t,
      is_active: !!t.is_active,
    }));
    
    return NextResponse.json(formattedTokens);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// POST: Add a new API token (encrypts before saving)
export async function POST(request: Request) {
  try {
    const { label, token } = await request.json();
    
    if (!label || !token) {
      return NextResponse.json({ error: 'Label and token are required' }, { status: 400 });
    }
    
    const db = await getDb();
    const id = crypto.randomUUID();
    const encryptedToken = encrypt(token);
    
    // Check if we already have any tokens. If not, make this one active.
    const countResult = await db.get('SELECT COUNT(*) as count FROM tokens');
    const isActive = countResult.count === 0 ? 1 : 0;
    
    await db.run(
      'INSERT INTO tokens (id, label, token, is_active) VALUES (?, ?, ?, ?)',
      [id, label, encryptedToken, isActive]
    );
    
    return NextResponse.json({
      id,
      label,
      is_active: !!isActive,
      message: 'Token added successfully',
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// PUT: Set a specific token as active
export async function PUT(request: Request) {
  try {
    const { id } = await request.json();
    
    if (!id) {
      return NextResponse.json({ error: 'Token ID is required' }, { status: 400 });
    }
    
    const db = await getDb();
    
    // Verify token exists
    const tokenExists = await db.get('SELECT id FROM tokens WHERE id = ?', [id]);
    if (!tokenExists) {
      return NextResponse.json({ error: 'Token not found' }, { status: 404 });
    }
    
    // Deactivate all tokens
    await db.run('UPDATE tokens SET is_active = 0');
    // Activate the chosen token
    await db.run('UPDATE tokens SET is_active = 1 WHERE id = ?', [id]);
    
    return NextResponse.json({ message: 'Active token updated successfully' });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// DELETE: Remove a token by ID
export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    
    if (!id) {
      return NextResponse.json({ error: 'Token ID is required' }, { status: 400 });
    }
    
    const db = await getDb();
    
    // Check if we are deleting the active token
    const tokenToDelete = await db.get('SELECT is_active FROM tokens WHERE id = ?', [id]);
    if (!tokenToDelete) {
      return NextResponse.json({ error: 'Token not found' }, { status: 404 });
    }
    
    await db.run('DELETE FROM tokens WHERE id = ?', [id]);
    
    // If we deleted the active token, make another one active if any exist
    if (tokenToDelete.is_active) {
      const nextToken = await db.get('SELECT id FROM tokens ORDER BY created_at DESC LIMIT 1');
      if (nextToken) {
        await db.run('UPDATE tokens SET is_active = 1 WHERE id = ?', [nextToken.id]);
      }
    }
    
    return NextResponse.json({ message: 'Token deleted successfully' });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
