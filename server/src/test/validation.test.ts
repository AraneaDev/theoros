import { describe, it, expect } from 'vitest';
import { validateUUID, validateSessionId, escapeLikePattern, validateEmail, validateUrlParam, validateElementParam } from '../utils/validation.js';

describe('Validation Utilities', () => {
  describe('validateUUID', () => {
    it('should accept valid UUIDs', () => {
      expect(validateUUID('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
      expect(validateUUID('123e4567-e89b-12d3-a456-426614174000')).toBe(true);
      expect(validateUUID('AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE')).toBe(true);
    });

    it('should reject invalid UUIDs', () => {
      expect(validateUUID('')).toBe(false);
      expect(validateUUID('not-a-uuid')).toBe(false);
      expect(validateUUID('550e8400-e29b-41d4-a716')).toBe(false); // too short
      expect(validateUUID('550e8400-e29b-41d4-a716-446655440000-extra')).toBe(false); // too long
      expect(validateUUID('550e8400e29b41d4a716446655440000')).toBe(false); // no dashes
      expect(validateUUID('gggggggg-gggg-gggg-gggg-gggggggggggg')).toBe(false); // invalid hex
    });
  });

  describe('validateSessionId', () => {
    it('should accept SDK format session IDs', () => {
      expect(validateSessionId('sess_2fb5e3e5')).toBe(true);
      expect(validateSessionId('sess_abc123def456')).toBe(true);
      expect(validateSessionId('sess_0')).toBe(true);
      expect(validateSessionId('SESS_ABC123')).toBe(true);
    });

    it('should accept UUID format session IDs', () => {
      expect(validateSessionId('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
      expect(validateSessionId('123e4567-e89b-12d3-a456-426614174000')).toBe(true);
    });

    it('should accept demo format session IDs', () => {
      expect(validateSessionId('demo-1768744801714-ueyo7z')).toBe(true);
      expect(validateSessionId('demo-abc123')).toBe(true);
      expect(validateSessionId('demo_session_123')).toBe(true);
    });

    it('should accept general alphanumeric session IDs', () => {
      expect(validateSessionId('session_123')).toBe(true);
      expect(validateSessionId('sess-123')).toBe(true);
      expect(validateSessionId('my-custom-session')).toBe(true);
      expect(validateSessionId('abc123')).toBe(true);
      expect(validateSessionId('TEST_SESSION_ID')).toBe(true);
    });

    it('should reject invalid session IDs', () => {
      expect(validateSessionId('')).toBe(false);
      expect(validateSessionId('sess_abc!@#')).toBe(false); // invalid characters
      expect(validateSessionId('session with spaces')).toBe(false); // spaces not allowed
      expect(validateSessionId('session.with.dots')).toBe(false); // dots not allowed
      expect(validateSessionId('session/path')).toBe(false); // slashes not allowed
    });

    it('should reject session IDs exceeding max length', () => {
      const longId = 'a'.repeat(129);
      expect(validateSessionId(longId)).toBe(false);

      // Should accept at exactly 128 chars
      const maxLengthId = 'a'.repeat(128);
      expect(validateSessionId(maxLengthId)).toBe(true);
    });

    it('should handle non-string inputs', () => {
      expect(validateSessionId(null as any)).toBe(false);
      expect(validateSessionId(undefined as any)).toBe(false);
      expect(validateSessionId(123 as any)).toBe(false);
    });
  });

  describe('escapeLikePattern', () => {
    it('should escape percent signs', () => {
      expect(escapeLikePattern('100%')).toBe('100\\%');
      expect(escapeLikePattern('%test%')).toBe('\\%test\\%');
    });

    it('should escape underscores', () => {
      expect(escapeLikePattern('test_value')).toBe('test\\_value');
      expect(escapeLikePattern('__init__')).toBe('\\_\\_init\\_\\_');
    });

    it('should escape backslashes', () => {
      expect(escapeLikePattern('path\\to\\file')).toBe('path\\\\to\\\\file');
    });

    it('should escape multiple special characters', () => {
      expect(escapeLikePattern('50%_off\\')).toBe('50\\%\\_off\\\\');
    });

    it('should leave normal strings unchanged', () => {
      expect(escapeLikePattern('normal text')).toBe('normal text');
      expect(escapeLikePattern('/api/v1/users')).toBe('/api/v1/users');
    });
  });

  describe('validateEmail', () => {
    it('should accept valid emails', () => {
      expect(validateEmail('test@example.com')).toBe(true);
      expect(validateEmail('user.name@domain.org')).toBe(true);
      expect(validateEmail('user+tag@example.co.uk')).toBe(true);
    });

    it('should reject invalid emails', () => {
      expect(validateEmail('')).toBe(false);
      expect(validateEmail('notanemail')).toBe(false);
      expect(validateEmail('@nodomain.com')).toBe(false);
      expect(validateEmail('noat.com')).toBe(false);
      expect(validateEmail('spaces in@email.com')).toBe(false);
    });
  });

  describe('validateUrlParam', () => {
    it('should accept valid URLs', () => {
      expect(validateUrlParam('https://example.com')).toEqual({ valid: true, value: 'https://example.com' });
      expect(validateUrlParam('/api/v1/users')).toEqual({ valid: true, value: '/api/v1/users' });
      expect(validateUrlParam('http://localhost:3000/path?query=1')).toEqual({ valid: true, value: 'http://localhost:3000/path?query=1' });
    });

    it('should trim whitespace', () => {
      expect(validateUrlParam('  https://example.com  ')).toEqual({ valid: true, value: 'https://example.com' });
      expect(validateUrlParam('\t/path\n')).toEqual({ valid: true, value: '/path' });
    });

    it('should return null value for empty inputs', () => {
      expect(validateUrlParam(undefined)).toEqual({ valid: true, value: null });
      expect(validateUrlParam('')).toEqual({ valid: true, value: null });
      expect(validateUrlParam('   ')).toEqual({ valid: true, value: null }); // whitespace only
    });

    it('should reject URLs exceeding max length', () => {
      const longUrl = 'https://example.com/' + 'a'.repeat(2000);
      const result = validateUrlParam(longUrl);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('too long');
    });

    it('should respect custom max length', () => {
      const url = 'https://example.com/path';
      const tooLong = validateUrlParam(url, 10);
      expect(tooLong.valid).toBe(false);
      expect(validateUrlParam(url, 100)).toEqual({ valid: true, value: url });
    });
  });

  describe('validateElementParam', () => {
    it('should accept valid element selectors', () => {
      expect(validateElementParam('#myId')).toEqual({ valid: true, value: '#myId' });
      expect(validateElementParam('.my-class')).toEqual({ valid: true, value: '.my-class' });
      expect(validateElementParam('button.submit-btn')).toEqual({ valid: true, value: 'button.submit-btn' });
      expect(validateElementParam('[data-testid="login"]')).toEqual({ valid: true, value: '[data-testid="login"]' });
    });

    it('should trim whitespace', () => {
      expect(validateElementParam('  #myId  ')).toEqual({ valid: true, value: '#myId' });
      expect(validateElementParam('\t.class\n')).toEqual({ valid: true, value: '.class' });
    });

    it('should return null value for empty inputs', () => {
      expect(validateElementParam(undefined)).toEqual({ valid: true, value: null });
      expect(validateElementParam('')).toEqual({ valid: true, value: null });
      expect(validateElementParam('   ')).toEqual({ valid: true, value: null }); // whitespace only
    });

    it('should reject elements exceeding max length', () => {
      const longSelector = '.class-' + 'a'.repeat(500);
      const result = validateElementParam(longSelector);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('too long');
    });

    it('should respect custom max length', () => {
      const selector = 'button.my-class';
      const tooLong = validateElementParam(selector, 5);
      expect(tooLong.valid).toBe(false);
      expect(validateElementParam(selector, 50)).toEqual({ valid: true, value: selector });
    });
  });
});
