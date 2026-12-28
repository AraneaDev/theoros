/**
 * Validation utilities for input sanitization and format checking
 */

import { getSetting } from '../settings.js';

export const MAX_PASSWORD_LENGTH = 128;
export const MAX_EMAIL_LENGTH = 255;

// UUID v4 format regex
export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Validates that a string is a valid UUID format
 */
export function validateUUID(id: string): boolean {
  return UUID_REGEX.test(id);
}

/**
 * Escapes special characters in LIKE/ILIKE patterns to prevent SQL injection
 * Escapes: \ % _
 */
export function escapeLikePattern(pattern: string): string {
  return pattern.replaceAll(/[\\%_]/g, '\\$&');
}

/**
 * Validates and sanitizes a URL parameter.
 * Returns a discriminated union: `{ valid: true, value }` or `{ valid: false, error }`.
 */
export function validateUrlParam(
  url: string | undefined,
  maxLength = 2000
): { valid: true; value: string | null } | { valid: false; error: string } {
  if (!url) return { valid: true, value: null };
  if (typeof url !== 'string') return { valid: false, error: 'URL must be a string' };
  const trimmed = url.trim();
  if (trimmed.length === 0) return { valid: true, value: null };
  if (trimmed.length > maxLength) {
    return { valid: false, error: `URL parameter too long (max ${maxLength} characters)` };
  }
  return { valid: true, value: trimmed };
}

/**
 * Validates and sanitizes an element selector parameter.
 * Returns a discriminated union: `{ valid: true, value }` or `{ valid: false, error }`.
 */
export function validateElementParam(
  element: string | undefined,
  maxLength = 500
): { valid: true; value: string | null } | { valid: false; error: string } {
  if (!element) return { valid: true, value: null };
  if (typeof element !== 'string') return { valid: false, error: 'Element must be a string' };
  const trimmed = element.trim();
  if (trimmed.length === 0) return { valid: true, value: null };
  if (trimmed.length > maxLength) {
    return { valid: false, error: `Element parameter too long (max ${maxLength} characters)` };
  }
  return { valid: true, value: trimmed };
}

/**
 * Simple email format validation (includes length check)
 */
export function validateEmail(email: string): boolean {
  if (email.length > MAX_EMAIL_LENGTH) return false;
  const emailRegex = /^[^\s@]+@[^\s@.]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validates password strength: min length (from settings), max 128, uppercase, lowercase, digit
 */
export function validatePasswordStrength(password: string): { valid: boolean; error?: string } {
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { valid: false, error: `Password must be ${MAX_PASSWORD_LENGTH} characters or less` };
  }
  const minLength = getSetting<number>('password_min_length');
  if (password.length < minLength) {
    return { valid: false, error: `Password must be at least ${minLength} characters` };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, error: 'Password must contain at least one lowercase letter' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, error: 'Password must contain at least one uppercase letter' };
  }
  if (!/\d/.test(password)) {
    return { valid: false, error: 'Password must contain at least one digit' };
  }
  return { valid: true };
}

/**
 * Validates a session ID format
 * Accepts:
 * - SDK format: sess_[a-z0-9]+ (e.g., sess_2fb5e3e5)
 * - Demo format: demo-xxx (e.g., demo-1768744801714-ueyo7z)
 * - Legacy UUID format
 * - General alphanumeric with hyphens/underscores (max 128 chars)
 */
export function validateSessionId(sessionId: string): boolean {
  if (!sessionId || typeof sessionId !== 'string') return false;
  if (sessionId.length > 128) return false;
  // Allow alphanumeric characters, hyphens, and underscores
  const generalSessionRegex = /^[a-zA-Z0-9_-]+$/;
  return generalSessionRegex.test(sessionId);
}

/**
 * Validates an IANA timezone string (e.g. "America/New_York").
 * Returns the timezone if valid, or null to default to UTC.
 */
export function validateTimezone(tz?: string): string | null {
  if (!tz || typeof tz !== 'string') return null;
  // Basic sanity check: IANA timezones are like Area/Location, max ~50 chars, no SQL-dangerous chars
  if (tz.length > 50 || !/^[A-Za-z_\-/+0-9]+$/.test(tz)) return null;
  try {
    // Use Intl to verify it's a real timezone
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}

/**
 * Validates optional date range query parameters.
 * Returns discriminated union for safe usage.
 */
export function validateDateRange(
  startDate?: string,
  endDate?: string
): { valid: true; start: Date | null; end: Date | null } | { valid: false; error: string } {
  if (!startDate && !endDate) {
    return { valid: true, start: null, end: null };
  }

  let start: Date | null = null;
  let end: Date | null = null;

  if (startDate) {
    start = new Date(startDate);
    if (Number.isNaN(start.getTime())) {
      return { valid: false, error: 'Invalid startDate format' };
    }
  }

  if (endDate) {
    end = new Date(endDate);
    if (Number.isNaN(end.getTime())) {
      return { valid: false, error: 'Invalid endDate format' };
    }
  }

  if (start && end && start > end) {
    return { valid: false, error: 'startDate must be before endDate' };
  }

  // Max range: 1 year
  if (start && end) {
    const oneYear = 365 * 24 * 60 * 60 * 1000;
    if (end.getTime() - start.getTime() > oneYear) {
      return { valid: false, error: 'Date range must not exceed 1 year' };
    }
  }

  return { valid: true, start, end };
}
