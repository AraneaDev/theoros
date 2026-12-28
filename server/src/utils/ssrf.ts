/**
 * SSRF Protection — shared internal network detection patterns.
 *
 * Used by both webhook registration (hostname-based fast check) and
 * webhook dispatch (DNS resolution check) to prevent Server-Side
 * Request Forgery attacks.
 *
 * IMPORTANT: keep these two lists in sync. Any pattern added here
 * protects both registration-time and dispatch-time checks.
 */

/** Patterns matching private/internal IPv4 and IPv6 addresses. */
export const INTERNAL_IP_PATTERNS: ReadonlyArray<RegExp> = [
  /^127\.\d+\.\d+\.\d+$/,          // IPv4 loopback
  /^10\.\d+\.\d+\.\d+$/,           // RFC 1918 Class A
  /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/, // RFC 1918 Class B
  /^192\.168\.\d+\.\d+$/,          // RFC 1918 Class C
  /^169\.254\.\d+\.\d+$/,          // Link-local IPv4
  /^0\.0\.0\.0$/,                   // Unspecified
  /^\[?::1\]?$/,                    // IPv6 loopback
  /^\[?fd[0-9a-f]{2}:/i,           // IPv6 ULA (Unique Local Address)
  /^\[?fe80:/i,                     // IPv6 link-local
];

/** Patterns matching internal/cloud-metadata hostnames. */
export const INTERNAL_HOSTNAME_PATTERNS: ReadonlyArray<RegExp> = [
  /^localhost$/i,
  /^metadata\.google\.internal$/i,  // GCP metadata service
  /\.local$/i,                      // mDNS / Bonjour
  /\.internal$/i,                   // Generic internal TLD
];

/** Check if an IP address is private/internal. */
export function isPrivateIP(ip: string): boolean {
  return INTERNAL_IP_PATTERNS.some(p => p.test(ip));
}

/** Check if a hostname matches known internal/private patterns. */
export function isInternalHostname(hostname: string): boolean {
  return (
    INTERNAL_IP_PATTERNS.some(p => p.test(hostname)) ||
    INTERNAL_HOSTNAME_PATTERNS.some(p => p.test(hostname))
  );
}
