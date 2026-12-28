import { afterEach, expect, it, vi } from 'vitest';
import { Theoros } from '../src/index.js';

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['https://stats.example.com', 'https://stats.example.com/api/v1/events'],
  ['http://localhost:9000/', 'http://localhost:9000/api/v1/events'],
  ['https://stats.example.com/api/v1/events', 'https://stats.example.com/api/v1/events'],
  ['https://example.com/collect', 'https://example.com/collect'],
])('sends events for %s to %s', async (endpoint, url) => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal('fetch', fetch);
  const tracker = new Theoros({ apiKey: 'key', endpoint });
  tracker.captureMessage('hello');
  await tracker.close();
  expect(fetch.mock.calls[0]?.[0]).toBe(url);
});
