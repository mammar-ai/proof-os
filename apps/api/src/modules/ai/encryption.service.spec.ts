import { EncryptionService } from './encryption.service';

describe('EncryptionService', () => {
  const originalKey = process.env.PROVIDER_KEY_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.PROVIDER_KEY_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  });

  afterEach(() => {
    process.env.PROVIDER_KEY_ENCRYPTION_KEY = originalKey;
  });

  it('round-trips plaintext through encrypt then decrypt', () => {
    const service = new EncryptionService();
    const ciphertext = service.encrypt('sk-super-secret-key');
    expect(ciphertext).not.toContain('sk-super-secret-key');
    expect(service.decrypt(ciphertext)).toBe('sk-super-secret-key');
  });

  it('produces different ciphertext for the same plaintext each call (random IV)', () => {
    const service = new EncryptionService();
    const a = service.encrypt('same-key');
    const b = service.encrypt('same-key');
    expect(a).not.toBe(b);
  });

  it('rejects a tampered ciphertext (GCM auth tag mismatch)', () => {
    const service = new EncryptionService();
    const ciphertext = service.encrypt('sk-super-secret-key');
    const tampered = ciphertext.slice(0, -4) + (ciphertext.slice(-4) === 'AAAA' ? 'BBBB' : 'AAAA');
    expect(() => service.decrypt(tampered)).toThrow();
  });

  it('throws at construction if the key is missing', () => {
    delete process.env.PROVIDER_KEY_ENCRYPTION_KEY;
    expect(() => new EncryptionService()).toThrow('PROVIDER_KEY_ENCRYPTION_KEY');
  });

  it('throws at construction if the key does not decode to 32 bytes', () => {
    process.env.PROVIDER_KEY_ENCRYPTION_KEY = Buffer.alloc(16, 1).toString('base64');
    expect(() => new EncryptionService()).toThrow('32 bytes');
  });
});
