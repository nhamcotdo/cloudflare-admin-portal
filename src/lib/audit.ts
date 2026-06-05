import { getDb } from './db';
import crypto from 'crypto';

export function getClientIp(request?: Request): string {
  if (!request) return 'unknown';
  const xForwardedFor = request.headers.get('x-forwarded-for');
  if (xForwardedFor) {
    return xForwardedFor.split(',')[0].trim();
  }
  const xRealIp = request.headers.get('x-real-ip');
  if (xRealIp) return xRealIp;
  return '127.0.0.1';
}

export async function logAuditEvent(
  userId: string,
  username: string,
  action: string,
  details: string,
  request?: Request
) {
  try {
    const db = await getDb();
    const id = crypto.randomUUID();
    const ipAddress = getClientIp(request);
    
    // Log to console (security-auditable format)
    console.log(`[AUDIT_LOG] Time: ${new Date().toISOString()} | User: ${username} (${userId}) | Action: ${action} | IP: ${ipAddress} | Details: ${details}`);
    
    // Log to DB
    await db.run(
      `INSERT INTO audit_logs (id, user_id, username, action, details, ip_address)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, userId, username, action, details, ipAddress]
    );
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}
