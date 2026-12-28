const MAX_STRING_LENGTH = 2000;

/**
 * Remove everything between "<" and the next ">". A scan rather than
 * /<[^>]*>/g, which takes quadratic time on input like "<<<<<<...".
 */
function stripTags(value: string): string {
  let result = '';
  let position = 0;
  while (position < value.length) {
    const open = value.indexOf('<', position);
    const close = open === -1 ? -1 : value.indexOf('>', open);
    if (close === -1) break;
    result += value.slice(position, open);
    position = close + 1;
  }
  return result + value.slice(position);
}

/**
 * Strip HTML tags, javascript: and base64 data: URIs and inline event handlers.
 * Runs on untrusted input, so every repetition is bounded.
 */
export function sanitizeText(value: string): string {
  return stripTags(value)
    .replaceAll(/javascript:/gi, '')
    .replaceAll(/data:[^,]{0,200};base64/gi, '')
    .replaceAll(/on\w{1,40}\s{0,20}=/gi, '');
}

/**
 * Sanitize string values in event payloads to prevent stored XSS.
 * Strips HTML tags, javascript: URIs, and inline event handlers.
 */
export function sanitizePayload(payload: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (typeof value === 'string') {
      sanitized[key] = sanitizeText(value).slice(0, MAX_STRING_LENGTH);
    } else if (Array.isArray(value)) {
      sanitized[key] = value.map(v => {
        if (typeof v === 'string') {
          return sanitizeText(v).slice(0, MAX_STRING_LENGTH);
        }
        if (typeof v === 'object' && v !== null) {
          return sanitizePayload(v as Record<string, unknown>);
        }
        return v;
      });
    } else if (typeof value === 'object' && value !== null) {
      sanitized[key] = sanitizePayload(value as Record<string, unknown>);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}
