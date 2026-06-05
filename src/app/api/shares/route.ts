import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { logAuditEvent } from '@/lib/audit';
import crypto from 'crypto';

// GET: Retrieve list of shares (both shared by me and shared with me)
export async function GET() {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const db = await getDb();

    // 1. Shares created by me
    const sharedByMe = await db.all(
      `SELECT s.id, s.share_type, s.target_id, s.permissions, s.created_at,
              u.username as shared_with,
              CASE 
                WHEN s.share_type = 'domain' THEN (SELECT name FROM zones WHERE id = s.target_id)
                WHEN s.share_type = 'token' THEN (SELECT label FROM tokens WHERE id = s.target_id)
                ELSE 'All Resources'
              END as target_name
       FROM shares s
       JOIN users u ON s.to_user_id = u.id
       WHERE s.from_user_id = ?
       ORDER BY s.created_at DESC`,
      [session.userId]
    );

    // 2. Shares received by me
    const sharedWithMe = await db.all(
      `SELECT s.id, s.share_type, s.target_id, s.permissions, s.created_at,
              u.username as shared_by,
              CASE 
                WHEN s.share_type = 'domain' THEN (SELECT name FROM zones WHERE id = s.target_id)
                WHEN s.share_type = 'token' THEN (SELECT label FROM tokens WHERE id = s.target_id)
                ELSE 'All Resources'
              END as target_name
       FROM shares s
       JOIN users u ON s.from_user_id = u.id
       WHERE s.to_user_id = ?
       ORDER BY s.created_at DESC`,
      [session.userId]
    );

    return NextResponse.json({
      sharedByMe,
      sharedWithMe,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// POST: Share a resource (or multiple resources) with another user
export async function POST(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { toUsername, shareType, targetId, targetIds, permissions } = await request.json();

    if (!toUsername || !shareType) {
      return NextResponse.json(
        { error: 'toUsername and shareType are required' },
        { status: 400 }
      );
    }

    let permissionsStr = 'dns,cache,rules';
    if (Array.isArray(permissions)) {
      if (permissions.length === 0) {
        return NextResponse.json({ error: 'At least one permission must be selected' }, { status: 400 });
      }
      permissionsStr = permissions.join(',');
    } else if (typeof permissions === 'string' && permissions.trim() !== '') {
      permissionsStr = permissions;
    }

    let targets: string[] = [];
    if (Array.isArray(targetIds)) {
      targets = targetIds;
    } else if (targetId) {
      targets = [targetId];
    }

    if (shareType !== 'all' && targets.length === 0) {
      return NextResponse.json(
        { error: 'targetId or targetIds are required when sharing specific domains or tokens' },
        { status: 400 }
      );
    }

    const db = await getDb();

    // 1. Look up recipient user
    const recipient = await db.get(
      'SELECT id FROM users WHERE username = ?',
      [toUsername.trim()]
    );
    if (!recipient) {
      return NextResponse.json(
        { error: `User "${toUsername}" does not exist` },
        { status: 404 }
      );
    }

    if (recipient.id === session.userId) {
      return NextResponse.json(
        { error: 'You cannot share resources with yourself' },
        { status: 400 }
      );
    }

    if (shareType === 'all') {
      // Check for duplicate share
      const existingShare = await db.get(
        `SELECT id FROM shares 
         WHERE from_user_id = ? AND to_user_id = ? AND share_type = 'all' AND target_id IS NULL`,
        [session.userId, recipient.id]
      );
      if (existingShare) {
        return NextResponse.json(
          { error: 'All resources are already shared with this user' },
          { status: 400 }
        );
      }

      // Insert the new share
      const id = crypto.randomUUID();
      await db.run(
        `INSERT INTO shares (id, from_user_id, to_user_id, share_type, target_id, permissions)
         VALUES (?, ?, ?, ?, NULL, ?)`,
        [id, session.userId, recipient.id, 'all', permissionsStr]
      );

      // Audit Log
      await logAuditEvent(
        session.userId,
        session.username,
        'SHARE_CREATE',
        `Shared all resources with user ${toUsername.trim()} (permissions: ${permissionsStr}).`,
        request
      );
    } else {
      const validTargets = targets.filter(t => typeof t === 'string' && t.trim() !== '');
      if (validTargets.length === 0) {
        return NextResponse.json(
          { error: 'No valid target IDs provided' },
          { status: 400 }
        );
      }

      let newlySharedCount = 0;
      await db.run('BEGIN TRANSACTION');
      try {
        for (const tid of validTargets) {
          const existingShare = await db.get(
            `SELECT id FROM shares 
             WHERE from_user_id = ? AND to_user_id = ? AND share_type = ? AND target_id = ?`,
            [session.userId, recipient.id, shareType, tid]
          );
          if (!existingShare) {
            const id = crypto.randomUUID();
            await db.run(
              `INSERT INTO shares (id, from_user_id, to_user_id, share_type, target_id, permissions)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [id, session.userId, recipient.id, shareType, tid, permissionsStr]
            );
            newlySharedCount++;
          }
        }
        await db.run('COMMIT');
      } catch (err) {
        await db.run('ROLLBACK');
        throw err;
      }

      if (newlySharedCount === 0) {
        return NextResponse.json(
          { error: 'All selected resources are already shared with this user' },
          { status: 400 }
        );
      }

      // Audit Log
      await logAuditEvent(
        session.userId,
        session.username,
        'SHARE_CREATE',
        `Shared ${newlySharedCount} ${shareType === 'domain' ? 'domain(s)' : 'token(s)'} with user ${toUsername.trim()} (targets: ${validTargets.join(', ')}, permissions: ${permissionsStr}).`,
        request
      );
    }

    return NextResponse.json({ success: true, message: 'Resource shared successfully' });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// DELETE: Revoke/delete a share
export async function DELETE(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Share ID is required' }, { status: 400 });
    }

    const db = await getDb();

    // Verify ownership of the share (only the sharer can revoke it)
    const share = await db.get(
      `SELECT s.from_user_id, s.share_type, s.target_id, u.username as shared_with_username 
       FROM shares s
       JOIN users u ON s.to_user_id = u.id
       WHERE s.id = ?`,
      [id]
    );

    if (!share) {
      return NextResponse.json({ error: 'Share not found' }, { status: 404 });
    }

    if (share.from_user_id !== session.userId) {
      return NextResponse.json(
        { error: 'You are not authorized to revoke this share' },
        { status: 403 }
      );
    }

    await db.run('DELETE FROM shares WHERE id = ?', [id]);

    // Audit Log
    await logAuditEvent(
      session.userId,
      session.username,
      'SHARE_REVOKE',
      `Revoked ${share.share_type} access shared with user ${share.shared_with_username} (target: ${share.target_id || 'all'}).`,
      request
    );

    return NextResponse.json({ success: true, message: 'Share revoked successfully' });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
