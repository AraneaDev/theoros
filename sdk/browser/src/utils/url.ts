// Auto-detect endpoint from script src
export function detectEndpoint(requireHttps: boolean, debug: boolean): string {
  const scripts = document.getElementsByTagName('script');
  for (let i = scripts.length - 1; i >= 0; i--) {
    const src = scripts[i]?.src || '';
    if (src.includes('t.js')) {
      const endpoint = src.replace(/t\.js.*$/, 'ingest');
      // Block insecure HTTP endpoints (except localhost/127.0.0.1)
      const isLocalhost = endpoint.includes('localhost') || endpoint.includes('127.0.0.1');
      if (requireHttps && endpoint.startsWith('http://') && !isLocalhost) {
        const errorMsg = '[Tracker] BLOCKED: Insecure HTTP endpoint detected. API key would be transmitted in plaintext. Use HTTPS or set requireHttps: false (not recommended).';
        if (debug) {
          console.error(errorMsg);
        }
        throw new Error(errorMsg);
      }
      return endpoint;
    }
  }
  return '/ingest';
}

// Sanitize referrer to remove sensitive query params
export function sanitizeReferrer(referrer: string): string {
  if (!referrer) return '';
  try {
    const url = new URL(referrer);
    // Remove query params that might contain sensitive data
    const sensitiveParams = ['token', 'key', 'auth', 'session', 'password', 'secret', 'code', 'state', 'email', 'user', 'login', 'credential', 'access_token', 'refresh_token', 'api_key'];
    for (const param of sensitiveParams) {
      url.searchParams.delete(param);
      // Also check for params containing these words
      for (const [key] of url.searchParams) {
        if (sensitiveParams.some(p => key.toLowerCase().includes(p))) {
          url.searchParams.delete(key);
        }
      }
    }
    return url.toString();
  } catch {
    // If URL parsing fails, return origin only
    return referrer.split('?')[0] || '';
  }
}
