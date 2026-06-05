import { NextResponse } from 'next/server';
import { getSessionUser, hashPassword, verifyPassword } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { logAuditEvent } from '@/lib/audit';

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { oldPassword, newPassword } = await request.json();
    if (!oldPassword || !newPassword) {
      return NextResponse.json(
        { error: 'Old password and new password are required' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const dbUser = await db.get(
      'SELECT password_hash FROM users WHERE id = ?',
      [user.userId]
    );

    if (!dbUser || !verifyPassword(oldPassword, dbUser.password_hash)) {
      return NextResponse.json(
        { error: 'Incorrect current password' },
        { status: 400 }
      );
    }

    const newHash = hashPassword(newPassword);
    await db.run(
      'UPDATE users SET password_hash = ? WHERE id = ?',
      [newHash, user.userId]
    );

    // Log the successful password change event
    await logAuditEvent(
      user.userId,
      user.username,
      'PASSWORD_CHANGE',
      `User ${user.username} successfully updated their account password.`,
      request
    );

    return NextResponse.json({ success: true, message: 'Password updated successfully' });
  } catch (error: any) {
    console.error('Change password error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update password' },
      { status: 500 }
    );
  }
}
