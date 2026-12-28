import { describe, it, expect } from 'vitest';
import { isDemoUser, isDemoProject, DEMO_USER_EMAIL, DEMO_PROJECT_NAME } from '../middleware/demo-protection.js';

describe('Demo Protection Helpers', () => {
  describe('isDemoUser', () => {
    it('should return true for demo user email', () => {
      expect(isDemoUser({ email: DEMO_USER_EMAIL })).toBe(true);
    });

    it('should return true for demo@example.com', () => {
      expect(isDemoUser({ email: 'demo@example.com' })).toBe(true);
    });

    it('should return false for non-demo email', () => {
      expect(isDemoUser({ email: 'admin@example.com' })).toBe(false);
    });

    it('should return false for empty email', () => {
      expect(isDemoUser({ email: '' })).toBe(false);
    });

    it('should be case-sensitive', () => {
      expect(isDemoUser({ email: 'Demo@example.com' })).toBe(false);
      expect(isDemoUser({ email: 'DEMO@EXAMPLE.COM' })).toBe(false);
    });
  });

  describe('isDemoProject', () => {
    it('should return true for demo project name', () => {
      expect(isDemoProject({ name: DEMO_PROJECT_NAME })).toBe(true);
    });

    it('should return true for "Demo Project"', () => {
      expect(isDemoProject({ name: 'Demo Project' })).toBe(true);
    });

    it('should return false for non-demo project', () => {
      expect(isDemoProject({ name: 'My Project' })).toBe(false);
    });

    it('should return false for empty name', () => {
      expect(isDemoProject({ name: '' })).toBe(false);
    });

    it('should be case-sensitive', () => {
      expect(isDemoProject({ name: 'demo project' })).toBe(false);
      expect(isDemoProject({ name: 'DEMO PROJECT' })).toBe(false);
    });
  });
});
