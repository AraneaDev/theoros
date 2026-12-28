import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { randomBytes } from 'node:crypto';

describe('Crypto module', () => {
  const VALID_KEY = randomBytes(32).toString('hex'); // 64-char hex string
  let originalEnv: string | undefined;

  beforeEach(() => {
    originalEnv = process.env.TOTP_ENCRYPTION_KEY;
    process.env.TOTP_ENCRYPTION_KEY = VALID_KEY;
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.TOTP_ENCRYPTION_KEY;
    } else {
      process.env.TOTP_ENCRYPTION_KEY = originalEnv;
    }
  });

  // Re-import each time to pick up env changes
  async function load() {
    return await import('../crypto.js');
  }

  describe('encrypt / decrypt round-trip', () => {
    it('should encrypt and decrypt a simple string', async () => {
      const { encrypt, decrypt } = await load();
      const plaintext = 'hello world';
      const encrypted = encrypt(plaintext);
      expect(encrypted).not.toBe(plaintext);
      expect(decrypt(encrypted)).toBe(plaintext);
    });

    it('should encrypt and decrypt an empty string', async () => {
      const { encrypt, decrypt } = await load();
      const encrypted = encrypt('');
      expect(decrypt(encrypted)).toBe('');
    });

    it('should encrypt and decrypt unicode text', async () => {
      const { encrypt, decrypt } = await load();
      const plaintext = 'secret key with unicode: \u00E9\u00E0\u00FC \uD83D\uDD12';
      expect(decrypt(encrypt(plaintext))).toBe(plaintext);
    });

    it('should encrypt and decrypt a long string', async () => {
      const { encrypt, decrypt } = await load();
      const plaintext = 'A'.repeat(10000);
      expect(decrypt(encrypt(plaintext))).toBe(plaintext);
    });

    it('should produce different ciphertexts for the same plaintext (random IV)', async () => {
      const { encrypt } = await load();
      const a = encrypt('same input');
      const b = encrypt('same input');
      expect(a).not.toBe(b);
    });
  });

  describe('encrypt output format', () => {
    it('should produce iv:ciphertext:tag hex format', async () => {
      const { encrypt } = await load();
      const encrypted = encrypt('test');
      const parts = encrypted.split(':');
      expect(parts).toHaveLength(3);
      // All parts should be hex
      for (const part of parts) {
        expect(part).toMatch(/^[0-9a-f]+$/);
      }
      // IV should be 12 bytes = 24 hex chars
      expect(parts[0]).toHaveLength(24);
      // Auth tag should be 16 bytes = 32 hex chars
      expect(parts[2]).toHaveLength(32);
    });
  });

  describe('decrypt error handling', () => {
    it('should throw on invalid format (missing parts)', async () => {
      const { decrypt } = await load();
      expect(() => decrypt('not-valid')).toThrow('Invalid encrypted format');
    });

    it('should throw on invalid format (too many parts)', async () => {
      const { decrypt } = await load();
      expect(() => decrypt('a:b:c:d')).toThrow('Invalid encrypted format');
    });

    it('should throw on tampered ciphertext', async () => {
      const { encrypt, decrypt } = await load();
      const encrypted = encrypt('secret');
      const parts = encrypted.split(':');
      // Flip a byte in the ciphertext
      const tampered = parts[0] + ':' + 'ff'.repeat(parts[1]!.length / 2) + ':' + parts[2];
      expect(() => decrypt(tampered)).toThrow();
    });

    it('should throw on tampered auth tag', async () => {
      const { encrypt, decrypt } = await load();
      const encrypted = encrypt('secret');
      const parts = encrypted.split(':');
      const tampered = parts[0] + ':' + parts[1] + ':' + '00'.repeat(16);
      expect(() => decrypt(tampered)).toThrow();
    });

    it('should throw on wrong auth tag length', async () => {
      const { decrypt } = await load();
      expect(() => decrypt('aabbccdd:eeff0011:aa')).toThrow('Invalid auth tag length');
    });
  });

  describe('getKey validation', () => {
    it('should throw when TOTP_ENCRYPTION_KEY is not set', async () => {
      delete process.env.TOTP_ENCRYPTION_KEY;
      const { encrypt } = await load();
      expect(() => encrypt('test')).toThrow('TOTP_ENCRYPTION_KEY');
    });

    it('should throw when TOTP_ENCRYPTION_KEY is too short', async () => {
      process.env.TOTP_ENCRYPTION_KEY = 'abcd1234';
      const { encrypt } = await load();
      expect(() => encrypt('test')).toThrow('64-character hex string');
    });

    it('should throw when TOTP_ENCRYPTION_KEY is too long', async () => {
      process.env.TOTP_ENCRYPTION_KEY = 'a'.repeat(128);
      const { encrypt } = await load();
      expect(() => encrypt('test')).toThrow('64-character hex string');
    });
  });

  describe('isEncrypted', () => {
    it('should return true for valid encrypted format', async () => {
      const { encrypt, isEncrypted } = await load();
      const encrypted = encrypt('test');
      expect(isEncrypted(encrypted)).toBe(true);
    });

    it('should return false for plain text', async () => {
      const { isEncrypted } = await load();
      expect(isEncrypted('hello world')).toBe(false);
    });

    it('should return false for partial format', async () => {
      const { isEncrypted } = await load();
      expect(isEncrypted('aabb:ccdd')).toBe(false);
    });

    it('should return false for non-hex characters', async () => {
      const { isEncrypted } = await load();
      expect(isEncrypted('ZZZZ:YYYY:XXXX')).toBe(false);
    });

    it('should return true for minimal hex triple', async () => {
      const { isEncrypted } = await load();
      expect(isEncrypted('ab:cd:ef')).toBe(true);
    });

    it('should return false for empty string', async () => {
      const { isEncrypted } = await load();
      expect(isEncrypted('')).toBe(false);
    });
  });
});
