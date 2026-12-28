import maxmind, { type CountryResponse, type Reader } from 'maxmind';
import { createServiceLogger } from '../utils/logger.js';

const log = createServiceLogger('geoip');

let reader: Reader<CountryResponse> | null = null;

const GEOIP_DB_PATH = process.env.GEOIP_DB_PATH || '/data/geoip/GeoLite2-Country.mmdb';

/** Load the MaxMind GeoLite2 database for country lookups. */
export async function initGeoIP(): Promise<void> {
  try {
    reader = await maxmind.open<CountryResponse>(GEOIP_DB_PATH);
    log.info({ path: GEOIP_DB_PATH }, 'GeoIP database loaded');
  } catch {
    log.warn({ path: GEOIP_DB_PATH }, 'GeoIP database not found — country tracking disabled');
  }
}

/** Return the ISO country code for an IP address, or null if unavailable. */
export function lookupCountry(ip: string): string | null {
  if (!reader) return null;
  try {
    const result = reader.get(ip);
    return result?.country?.iso_code || null;
  } catch {
    return null;
  }
}
