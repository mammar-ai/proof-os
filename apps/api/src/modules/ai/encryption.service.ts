import { Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // recommended GCM IV size
const AUTH_TAG_LENGTH = 16;

/**
 * AES-256-GCM at rest for BYOK provider keys. The data-encryption key comes
 * directly from PROVIDER_KEY_ENCRYPTION_KEY -- a simplification of the
 * architecture doc's KMS-wrapped design (see the M4 plan header for why).
 * Ciphertext layout: base64(iv || authTag || ciphertext), so the whole
 * thing fits in one TEXT column (ai_provider_configs.encrypted_key).
 */
@Injectable()
export class EncryptionService {
  private readonly key: Buffer;

  constructor() {
    const keyB64 = process.env.PROVIDER_KEY_ENCRYPTION_KEY;
    if (!keyB64) {
      throw new Error('PROVIDER_KEY_ENCRYPTION_KEY is not configured');
    }
    this.key = Buffer.from(keyB64, 'base64');
    if (this.key.length !== 32) {
      throw new Error('PROVIDER_KEY_ENCRYPTION_KEY must decode to 32 bytes');
    }
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv(ALGORITHM, this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return Buffer.concat([iv, authTag, ciphertext]).toString('base64');
  }

  decrypt(encoded: string): string {
    const raw = Buffer.from(encoded, 'base64');
    const iv = raw.subarray(0, IV_LENGTH);
    const authTag = raw.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
    const ciphertext = raw.subarray(IV_LENGTH + AUTH_TAG_LENGTH);
    const decipher = createDecipheriv(ALGORITHM, this.key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  }
}
