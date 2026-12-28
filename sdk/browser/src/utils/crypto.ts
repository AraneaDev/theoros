// Generate cryptographically secure random string (16 bytes = 128 bits of entropy)
export function secureRandomId(): string {
  // Check if crypto API is available
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const array = new Uint8Array(16);
    crypto.getRandomValues(array);
    return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
  }
  // Fallback for older browsers without crypto API
  console.warn('[Tracker] crypto.getRandomValues unavailable — using Math.random (reduced entropy)');
  let result = '';
  for (let i = 0; i < 32; i++) {
    result += Math.floor(Math.random() * 16).toString(16);
  }
  return result;
}
