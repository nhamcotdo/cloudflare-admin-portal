import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { encrypt } from '@/lib/encryption';
import { getSessionUser } from '@/lib/auth';
import crypto from 'crypto';

// GET: Retrieve the list of all tokens accessible to the current user (owned + shared)
export async function GET() {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const db = await getDb();
    
    // Retrieve owned tokens and shared tokens in a unified list
    const tokens = await db.all(
      `SELECT id, label, is_active, created_at, NULL as owner_username, 0 as is_shared 
       FROM tokens 
       WHERE owner_user_id = ?
       
       UNION ALL
       
       SELECT t.id, t.label, 0 as is_active, t.created_at, u.username as owner_username, 1 as is_shared
       FROM tokens t
       JOIN shares s ON t.id = s.target_id
       JOIN users u ON t.owner_user_id = u.id
       WHERE s.to_user_id = ? AND s.share_type = 'token'
       
       UNION ALL
       
       SELECT t.id, t.label, 0 as is_active, t.created_at, u.username as owner_username, 1 as is_shared
       FROM tokens t
       JOIN shares s ON t.owner_user_id = s.from_user_id
       JOIN users u ON t.owner_user_id = u.id
       WHERE s.to_user_id = ? AND s.share_type = 'all'
       
       ORDER BY created_at DESC`,
      [session.userId, session.userId, session.userId]
    );
    
    // Convert is_active number to boolean
    const formattedTokens = tokens.map((t) => ({
      ...t,
      is_active: !!t.is_active,
      is_shared: !!t.is_shared,
    }));
    
    return NextResponse.json(formattedTokens);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// POST: Add a new API token owned by the current logged-in user (encrypts before saving)
export async function POST(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { label, token } = await request.json();
    
    if (!label || !token) {
      return NextResponse.json({ error: 'Label and token are required' }, { status: 400 });
    }
    
    const db = await getDb();
    const id = crypto.randomUUID();
    const encryptedToken = encrypt(token);
    
    // Check if current user already has any tokens. If not, make this one active.
    const countResult = await db.get(
      'SELECT COUNT(*) as count FROM tokens WHERE owner_user_id = ?',
      [session.userId]
    );
    const isActive = countResult.count === 0 ? 1 : 0;
    
    await db.run(
      'INSERT INTO tokens (id, label, token, is_active, owner_user_id) VALUES (?, ?, ?, ?, ?)',
      [id, label, encryptedToken, isActive, session.userId]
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

// PUT: Set a specific token as active or edit token metadata (only for tokens owned by the user)
export async function PUT(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { id, label, token } = await request.json();
    
    if (!id) {
      return NextResponse.json({ error: 'Token ID is required' }, { status: 400 });
    }
    
    const db = await getDb();
    
    // Verify token exists and is owned by the current user
    const tokenExists = await db.get(
      'SELECT id, label, token FROM tokens WHERE id = ? AND owner_user_id = ?',
      [id, session.userId]
    );
    if (!tokenExists) {
      return NextResponse.json({ error: 'Token not found or unauthorized' }, { status: 404 });
    }

    if (label !== undefined || token !== undefined) {
      // Edit token metadata mode
      const updates: string[] = [];
      const params: any[] = [];

      if (label !== undefined) {
        if (!label.trim()) {
          return NextResponse.json({ error: 'Label cannot be empty' }, { status: 400 });
        }
        updates.push('label = ?');
        params.push(label.trim());
      }

      if (token !== undefined) {
        if (!token.trim()) {
          return NextResponse.json({ error: 'Token value cannot be empty' }, { status: 400 });
        }
        const encryptedToken = encrypt(token.trim());
        updates.push('token = ?');
        params.push(encryptedToken);
      }

      if (updates.length > 0) {
        params.push(id, session.userId);
        await db.run(
          `UPDATE tokens SET ${updates.join(', ')} WHERE id = ? AND owner_user_id = ?`,
          params
        );
      }
      
      return NextResponse.json({ message: 'Token updated successfully' });
    } else {
      // Toggle active token mode
      // Deactivate all tokens owned by the current user
      await db.run('UPDATE tokens SET is_active = 0 WHERE owner_user_id = ?', [session.userId]);
      // Activate the chosen token
      await db.run('UPDATE tokens SET is_active = 1 WHERE id = ? AND owner_user_id = ?', [id, session.userId]);
      
      return NextResponse.json({ message: 'Active token updated successfully' });
    }
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// DELETE: Remove a token by ID (only for tokens owned by the user)
export async function DELETE(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    
    if (!id) {
      return NextResponse.json({ error: 'Token ID is required' }, { status: 400 });
    }
    
    const db = await getDb();
    
    // Check if the token is owned by current user
    const tokenToDelete = await db.get(
      'SELECT is_active FROM tokens WHERE id = ? AND owner_user_id = ?',
      [id, session.userId]
    );
    if (!tokenToDelete) {
      return NextResponse.json({ error: 'Token not found or unauthorized' }, { status: 404 });
    }
    
    await db.run('DELETE FROM tokens WHERE id = ? AND owner_user_id = ?', [id, session.userId]);
    
    // If we deleted the active token, make another owned token active if any exist
    if (tokenToDelete.is_active) {
      const nextToken = await db.get(
        'SELECT id FROM tokens WHERE owner_user_id = ? ORDER BY created_at DESC LIMIT 1',
        [session.userId]
      );
      if (nextToken) {
        await db.run('UPDATE tokens SET is_active = 1 WHERE id = ?', [nextToken.id]);
      }
    }
    
    return NextResponse.json({ message: 'Token deleted successfully' });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
