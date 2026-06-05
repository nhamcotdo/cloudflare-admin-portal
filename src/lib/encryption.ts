import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';

// Derive a 32-byte key from the environment variable (fallback for build time if not set)
const rawKey = process.env.ENCRYPTION_KEY || 'default-fallback-key-for-development-build-only-change-in-production';
const ENCRYPTION_KEY = crypto.createHash('sha256').update(rawKey).digest();

if (!process.env.ENCRYPTION_KEY) {
  console.warn('⚠️ WARNING: ENCRYPTION_KEY environment variable is not set. Using a fallback key for development.');
}

/**
 * Encrypt a plain text string using AES-256-GCM.
 * Returns the result in the format: ivHex:encryptedHex:authTagHex
 */
export function encrypt(text: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, ENCRYPTION_KEY, iv);
  
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  
  const authTag = cipher.getAuthTag().toString('hex');
  
  return `${iv.toString('hex')}:${encrypted}:${authTag}`;
}

/**
 * Decrypt an encrypted string in the format: ivHex:encryptedHex:authTagHex
 */
export function decrypt(encryptedText: string): string {
  try {
    const parts = encryptedText.split(':');
    if (parts.length !== 3) {
      throw new Error('Invalid encrypted text format');
    }
    
    const [ivHex, encryptedHex, authTagHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    
    const decipher = crypto.createDecipheriv(ALGORITHM, ENCRYPTION_KEY, iv);
    decipher.setAuthTag(authTag);
    
    let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
  } catch (error: any) {
    throw new Error(`Decryption failed: ${error.message}`);
  }
}
