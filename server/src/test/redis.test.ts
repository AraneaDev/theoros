import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// --- Mock ioredis -----------------------------------------------------------
const mockPing = vi.fn();
const mockQuit = vi.fn();
const mockDisconnect = vi.fn();
const mockOn = vi.fn();
const mockConnect = vi.fn();

const constructorSpy = vi.fn();

vi.mock('ioredis', () => {
  class MockRedis {
    constructor(opts: Record<string, unknown>) {
      constructorSpy(opts);
    }
    ping = mockPing;
    quit = mockQuit;
    disconnect = mockDisconnect;
    on = mockOn;
    connect = mockConnect;
  }
  return { Redis: MockRedis };
});

// Save/restore env vars
const originalEnv: Record<string, string | undefined> = {};

function setEnv(vars: Record<string, string | undefined>) {
  for (const [key, val] of Object.entries(vars)) {
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }
}

describe('Redis client module', () => {
  let initRedis: typeof import('../redis.js').initRedis;
  let getRedis: typeof import('../redis.js').getRedis;
  let redisHealthCheck: typeof import('../redis.js').redisHealthCheck;
  let disconnectRedis: typeof import('../redis.js').disconnectRedis;
  let _resetClient: typeof import('../redis.js')._resetClient;

  beforeEach(async () => {
    // Snapshot env
    originalEnv.REDIS_HOST = process.env.REDIS_HOST;
    originalEnv.REDIS_PORT = process.env.REDIS_PORT;
    originalEnv.REDIS_PASSWORD = process.env.REDIS_PASSWORD;

    // Clear env
    delete process.env.REDIS_HOST;
    delete process.env.REDIS_PORT;
    delete process.env.REDIS_PASSWORD;

    // Reset all mocks
    vi.clearAllMocks();
    mockPing.mockReset();
    mockQuit.mockReset();
    mockDisconnect.mockReset();
    mockOn.mockReset();
    mockConnect.mockReset();
    constructorSpy.mockReset();

    // Fresh import so module-level `client` resets via _resetClient
    const mod = await import('../redis.js');
    initRedis = mod.initRedis;
    getRedis = mod.getRedis;
    redisHealthCheck = mod.redisHealthCheck;
    disconnectRedis = mod.disconnectRedis;
    _resetClient = mod._resetClient;

    // Ensure clean state
    _resetClient();
  });

  afterEach(() => {
    // Restore env
    setEnv(originalEnv);
  });

  // -----------------------------------------------------------------------
  // initRedis
  // -----------------------------------------------------------------------
  describe('initRedis()', () => {
    it('returns null when REDIS_HOST is not set', () => {
      const result = initRedis();
      expect(result).toBeNull();
      expect(constructorSpy).not.toHaveBeenCalled();
    });

    it('creates and returns a client when REDIS_HOST is set', () => {
      process.env.REDIS_HOST = 'redis.local';
      const client = initRedis();
      expect(client).not.toBeNull();
      expect(constructorSpy).toHaveBeenCalledOnce();
      expect(constructorSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          host: 'redis.local',
          lazyConnect: true,
          maxRetriesPerRequest: 3,
        }),
      );
    });

    it('returns the same client on subsequent calls (idempotent)', () => {
      process.env.REDIS_HOST = 'redis.local';
      const first = initRedis();
      const second = initRedis();
      expect(first).toBe(second);
      expect(constructorSpy).toHaveBeenCalledOnce();
    });

    it('uses default port 6379 when REDIS_PORT is not set', () => {
      process.env.REDIS_HOST = 'redis.local';
      initRedis();
      expect(constructorSpy).toHaveBeenCalledWith(
        expect.objectContaining({ port: 6379 }),
      );
    });

    it('passes custom port from REDIS_PORT', () => {
      process.env.REDIS_HOST = 'redis.local';
      process.env.REDIS_PORT = '6380';
      initRedis();
      expect(constructorSpy).toHaveBeenCalledWith(
        expect.objectContaining({ port: 6380 }),
      );
    });

    it('passes password from REDIS_PASSWORD', () => {
      process.env.REDIS_HOST = 'redis.local';
      process.env.REDIS_PASSWORD = 's3cret';
      initRedis();
      expect(constructorSpy).toHaveBeenCalledWith(
        expect.objectContaining({ password: 's3cret' }),
      );
    });

    it('sets password to undefined when REDIS_PASSWORD is not set', () => {
      process.env.REDIS_HOST = 'redis.local';
      initRedis();
      expect(constructorSpy).toHaveBeenCalledWith(
        expect.objectContaining({ password: undefined }),
      );
    });

    it('registers error, connect, and close event listeners', () => {
      process.env.REDIS_HOST = 'redis.local';
      initRedis();
      const eventNames = mockOn.mock.calls.map((c: unknown[]) => c[0]);
      expect(eventNames).toContain('error');
      expect(eventNames).toContain('connect');
      expect(eventNames).toContain('close');
    });
  });

  // -----------------------------------------------------------------------
  // getRedis
  // -----------------------------------------------------------------------
  describe('getRedis()', () => {
    it('returns null when no client has been initialised', () => {
      expect(getRedis()).toBeNull();
    });

    it('returns the client after initRedis()', () => {
      process.env.REDIS_HOST = 'redis.local';
      const client = initRedis();
      expect(getRedis()).toBe(client);
    });
  });

  // -----------------------------------------------------------------------
  // redisHealthCheck
  // -----------------------------------------------------------------------
  describe('redisHealthCheck()', () => {
    it('returns false when no client exists', async () => {
      expect(await redisHealthCheck()).toBe(false);
    });

    it('returns true when ping responds with PONG', async () => {
      process.env.REDIS_HOST = 'redis.local';
      initRedis();
      mockPing.mockResolvedValue('PONG');

      expect(await redisHealthCheck()).toBe(true);
    });

    it('returns false when ping throws', async () => {
      process.env.REDIS_HOST = 'redis.local';
      initRedis();
      mockPing.mockRejectedValue(new Error('Connection lost'));

      expect(await redisHealthCheck()).toBe(false);
    });
  });

  // -----------------------------------------------------------------------
  // disconnectRedis
  // -----------------------------------------------------------------------
  describe('disconnectRedis()', () => {
    it('is a no-op when no client exists', async () => {
      await expect(disconnectRedis()).resolves.toBeUndefined();
      expect(mockQuit).not.toHaveBeenCalled();
      expect(mockDisconnect).not.toHaveBeenCalled();
    });

    it('calls quit() on success', async () => {
      process.env.REDIS_HOST = 'redis.local';
      initRedis();
      mockQuit.mockResolvedValue('OK');

      await disconnectRedis();

      expect(mockQuit).toHaveBeenCalledOnce();
      expect(mockDisconnect).not.toHaveBeenCalled();
      // Client should be nulled out
      expect(getRedis()).toBeNull();
    });

    it('falls back to disconnect() when quit() throws', async () => {
      process.env.REDIS_HOST = 'redis.local';
      initRedis();
      mockQuit.mockRejectedValue(new Error('quit timeout'));

      await disconnectRedis();

      expect(mockQuit).toHaveBeenCalledOnce();
      expect(mockDisconnect).toHaveBeenCalledOnce();
      expect(getRedis()).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // _resetClient
  // -----------------------------------------------------------------------
  describe('_resetClient()', () => {
    it('sets the client reference to null', () => {
      process.env.REDIS_HOST = 'redis.local';
      initRedis();
      expect(getRedis()).not.toBeNull();

      _resetClient();
      expect(getRedis()).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // retryStrategy
  // -----------------------------------------------------------------------
  describe('retryStrategy', () => {
    it('returns increasing delays up to 5000ms', () => {
      process.env.REDIS_HOST = 'redis.local';
      initRedis();

      const opts = constructorSpy.mock.calls[0]![0] as Record<string, unknown>;
      const retryStrategy = opts.retryStrategy as (times: number) => number | null;

      // times=1 -> min(200, 5000) = 200
      expect(retryStrategy(1)).toBe(200);
      // times=2 -> min(400, 5000) = 400
      expect(retryStrategy(2)).toBe(400);
      // times=5 -> min(1000, 5000) = 1000
      expect(retryStrategy(5)).toBe(1000);
      // times=10 -> min(2000, 5000) = 2000
      expect(retryStrategy(10)).toBe(2000);
    });

    it('never exceeds 5000ms (Math.min cap) for allowed attempts', () => {
      process.env.REDIS_HOST = 'redis.local';
      initRedis();

      const opts = constructorSpy.mock.calls[0]![0] as Record<string, unknown>;
      const retryStrategy = opts.retryStrategy as (times: number) => number | null;

      // Verify all allowed attempts (1-10) produce delays <= 5000
      for (let t = 1; t <= 10; t++) {
        const delay = retryStrategy(t);
        expect(delay).toBeGreaterThan(0);
        expect(delay).toBeLessThanOrEqual(5000);
        expect(delay).toBe(Math.min(t * 200, 5000));
      }
    });

    it('returns null (give up) after 10 attempts', () => {
      process.env.REDIS_HOST = 'redis.local';
      initRedis();

      const opts = constructorSpy.mock.calls[0]![0] as Record<string, unknown>;
      const retryStrategy = opts.retryStrategy as (times: number) => number | null;

      expect(retryStrategy(11)).toBeNull();
      expect(retryStrategy(20)).toBeNull();
    });
  });
});
