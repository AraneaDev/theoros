import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock webhookDispatcher
vi.mock('../services/webhookDispatcher.js', () => ({
  probeWebhook: vi.fn(),
  reEnableWebhook: vi.fn(),
  recordRecoveryFailure: vi.fn(),
}));

import { query } from '../db.js';
import { probeWebhook, reEnableWebhook, recordRecoveryFailure } from '../services/webhookDispatcher.js';
import { getBackoffMs, getNextProbeTime, runRecoveryCycle, startWebhookRecovery, stopWebhookRecovery } from '../services/webhookRecovery.js';

describe('Webhook Recovery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stopWebhookRecovery();
  });

  describe('getBackoffMs()', () => {
    it('returns 1h for attempt 0', () => {
      expect(getBackoffMs(0)).toBe(1 * 60 * 60 * 1000);
    });

    it('returns 4h for attempt 1', () => {
      expect(getBackoffMs(1)).toBe(4 * 60 * 60 * 1000);
    });

    it('returns 24h for attempt 2', () => {
      expect(getBackoffMs(2)).toBe(24 * 60 * 60 * 1000);
    });

    it('returns 24h for attempt 3+', () => {
      expect(getBackoffMs(3)).toBe(24 * 60 * 60 * 1000);
      expect(getBackoffMs(10)).toBe(24 * 60 * 60 * 1000);
    });
  });

  describe('getNextProbeTime()', () => {
    it('computes correct next probe time', () => {
      const disabledAt = '2026-02-18T10:00:00Z';
      const next = getNextProbeTime(disabledAt, 0);
      // attempt 0 = 1h later
      expect(next.toISOString()).toBe('2026-02-18T11:00:00.000Z');
    });

    it('uses correct backoff for later attempts', () => {
      const disabledAt = '2026-02-18T10:00:00Z';
      const next = getNextProbeTime(disabledAt, 1);
      // attempt 1 = 4h later
      expect(next.toISOString()).toBe('2026-02-18T14:00:00.000Z');
    });
  });

  describe('runRecoveryCycle()', () => {
    it('skips webhooks not yet due for probing', async () => {
      // Disabled 30 minutes ago, attempt 0 (backoff = 1h) — not due yet
      vi.mocked(query).mockResolvedValueOnce({
        rows: [{
          id: 'wh-1',
          url: 'https://example.com/hook',
          secret: null,
          disabled_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
          recovery_attempts: 0,
        }]
      } as any);

      await runRecoveryCycle();

      expect(probeWebhook).not.toHaveBeenCalled();
    });

    it('probes webhooks that are past their backoff window', async () => {
      // Disabled 2 hours ago, attempt 0 (backoff = 1h) — due
      vi.mocked(query).mockResolvedValueOnce({
        rows: [{
          id: 'wh-1',
          url: 'https://example.com/hook',
          secret: 'secret',
          disabled_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
          recovery_attempts: 0,
        }]
      } as any);
      vi.mocked(probeWebhook).mockResolvedValueOnce(true);

      await runRecoveryCycle();

      expect(probeWebhook).toHaveBeenCalledWith('https://example.com/hook', 'secret');
      expect(reEnableWebhook).toHaveBeenCalledWith('wh-1');
    });

    it('records failure when probe fails', async () => {
      vi.mocked(query).mockResolvedValueOnce({
        rows: [{
          id: 'wh-1',
          url: 'https://example.com/hook',
          secret: null,
          disabled_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
          recovery_attempts: 0,
        }]
      } as any);
      vi.mocked(probeWebhook).mockResolvedValueOnce(false);

      await runRecoveryCycle();

      expect(recordRecoveryFailure).toHaveBeenCalledWith('wh-1');
      expect(reEnableWebhook).not.toHaveBeenCalled();
    });

    it('does nothing when no disabled webhooks exist', async () => {
      vi.mocked(query).mockResolvedValueOnce({ rows: [] } as any);

      await runRecoveryCycle();

      expect(probeWebhook).not.toHaveBeenCalled();
    });
  });

  describe('startWebhookRecovery / stopWebhookRecovery', () => {
    it('starts and stops without error', () => {
      startWebhookRecovery();
      stopWebhookRecovery();
    });

    it('calling start twice does not create duplicate timers', () => {
      startWebhookRecovery();
      startWebhookRecovery();
      stopWebhookRecovery();
    });
  });
});
