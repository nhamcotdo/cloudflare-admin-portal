import crypto from 'crypto';
import { cookies } from 'next/headers';
import { getDb } from './db';

// 1. Password Hashing (PBKDF2)
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hash] = parts;
  const verifyHash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return hash === verifyHash;
}

// 2. Signed Session Tokens (HMAC-SHA256)
// TTL: 7 days (7 * 24 * 60 * 60 * 1000 milliseconds)
const SESSION_TTL = 7 * 24 * 60 * 60 * 1000;

export function createSessionToken(userId: string, username: string): string {
  const expiresAt = Date.now() + SESSION_TTL;
  const payload = JSON.stringify({ userId, username, expiresAt });
  
  const encryptionKey = process.env.ENCRYPTION_KEY || 'default_secret_key_at_least_32_bytes_long';
  const signature = crypto
    .createHmac('sha256', encryptionKey)
    .update(payload)
    .digest('hex');
    
  return `${Buffer.from(payload).toString('base64')}.${signature}`;
}

export interface SessionData {
  userId: string;
  username: string;
}

export function verifySessionToken(token: string): SessionData | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    
    const [payloadBase64, signature] = parts;
    const payloadStr = Buffer.from(payloadBase64, 'base64').toString('utf-8');
    
    const encryptionKey = process.env.ENCRYPTION_KEY || 'default_secret_key_at_least_32_bytes_long';
    const expectedSignature = crypto
      .createHmac('sha256', encryptionKey)
      .update(payloadStr)
      .digest('hex');
      
    if (signature !== expectedSignature) {
      return null;
    }
    
    const data = JSON.parse(payloadStr);
    
    // Check expiration
    if (Date.now() > data.expiresAt) {
      return null; // Expired
    }
    
    return {
      userId: data.userId,
      username: data.username
    };
  } catch (e) {
    return null;
  }
}

// 3. Next.js Request Cookie helper
export async function getSessionUser(): Promise<SessionData | null> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get('session');
  if (!sessionCookie || !sessionCookie.value) {
    return null;
  }
  return verifySessionToken(sessionCookie.value);
}
