import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock logger module
const logInfoMock = vi.fn();
const logWarnMock = vi.fn();
vi.mock('../utils/logger.js', () => ({
  createServiceLogger: vi.fn().mockReturnValue({
    info: (...args: unknown[]) => logInfoMock(...args),
    warn: (...args: unknown[]) => logWarnMock(...args),
    error: vi.fn(),
  }),
}));

// Mock maxmind module
const openMock = vi.fn();
vi.mock('maxmind', () => ({
  default: {
    open: (...args: unknown[]) => openMock(...args),
  },
}));

import { initGeoIP, lookupCountry } from '../services/geoip.js';

describe('GeoIP Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('lookupCountry()', () => {
    it('returns null when DB not loaded', () => {
      // Before initGeoIP is called, reader is null
      const result = lookupCountry('8.8.8.8');
      expect(result).toBeNull();
    });
  });

  describe('initGeoIP()', () => {
    it('logs warning when file is missing (no throw)', async () => {
      openMock.mockRejectedValueOnce(new Error('ENOENT: file not found'));

      await initGeoIP();

      expect(logWarnMock).toHaveBeenCalledWith(
        expect.objectContaining({ path: expect.any(String) }),
        'GeoIP database not found — country tracking disabled'
      );
    });

    it('logs info when DB loads successfully', async () => {
      const mockReader = { get: vi.fn() };
      openMock.mockResolvedValueOnce(mockReader);

      await initGeoIP();

      expect(logInfoMock).toHaveBeenCalledWith(
        expect.objectContaining({ path: expect.any(String) }),
        'GeoIP database loaded'
      );
    });

    it('lookupCountry returns country code after successful init', async () => {
      const mockReader = {
        get: vi.fn().mockReturnValue({ country: { iso_code: 'US' } }),
      };
      openMock.mockResolvedValueOnce(mockReader);

      await initGeoIP();

      const result = lookupCountry('8.8.8.8');
      expect(result).toBe('US');
      expect(mockReader.get).toHaveBeenCalledWith('8.8.8.8');
    });

    it('lookupCountry returns null for IPs with no country data', async () => {
      const mockReader = {
        get: vi.fn().mockReturnValue(null),
      };
      openMock.mockResolvedValueOnce(mockReader);

      await initGeoIP();

      const result = lookupCountry('127.0.0.1');
      expect(result).toBeNull();
    });

    it('lookupCountry returns null when reader.get throws', async () => {
      const mockReader = {
        get: vi.fn().mockImplementation(() => { throw new Error('invalid IP'); }),
      };
      openMock.mockResolvedValueOnce(mockReader);

      await initGeoIP();

      const result = lookupCountry('not-an-ip');
      expect(result).toBeNull();
    });
  });
});
