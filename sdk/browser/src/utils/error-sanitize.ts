/**
 * PII scrubbing for error messages and stack traces.
 * Strips emails, filesystem user paths, IPv4 addresses, and credential patterns.
 */

const EMAIL_RE = /[\w.-]+@[\w.-]+\.\w+/g;
const UNIX_PATH_RE = /\/home\/\w+\//g;
const WIN_PATH_RE = /C:\\Users\\\w+\\/gi;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const CREDENTIAL_RE = /(?:token|key|secret|password|auth|bearer)[\s]*[=:]\s*\S+/gi;

/** Scrub PII patterns from a string (error message or stack trace). */
export function scrubPii(text: string): string {
  return text
    .replace(EMAIL_RE, '[email]')
    .replace(UNIX_PATH_RE, '/home/[user]/')
    .replace(WIN_PATH_RE, 'C:\\Users\\[user]\\')
    .replace(IPV4_RE, '[ip]')
    .replace(CREDENTIAL_RE, (match) => {
      const sep = match.indexOf('=') !== -1 ? '=' : ':';
      const prefix = match.slice(0, match.indexOf(sep) + 1);
      return `${prefix} [redacted]`;
    });
}

/**
 * Simple djb2 string hash. Returns a hex string.
 * Used for code-structural error fingerprinting (no crypto needed).
 */
export function djb2Hash(str: string): string {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16);
}
