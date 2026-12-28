import { describe, expect, it } from 'vitest';
import { sanitizePayload, sanitizeText } from '../utils/sanitize.js';

describe('sanitizeText', () => {
  it('does not let removing one tag assemble another', () => {
    expect(sanitizeText('<scr<b>ipt>alert(1)')).not.toMatch(/<script/i);
  });

  it('keeps text around tags and an unclosed bracket', () => {
    expect(sanitizeText('a <b>bold</b> c < d')).toBe('a bold c < d');
  });

  it('cleans strings inside arrays the same way', () => {
    expect(sanitizePayload({ tags: ['<i>x</i> javascript:y'] })).toEqual({ tags: ['x y'] });
  });

  it.each(['<', 'data:', 'on', 'data:;'])('handles 1 MB of repeated %j without blocking', (unit) => {
    const input = unit.repeat(Math.floor(1_000_000 / unit.length));
    const start = performance.now();
    sanitizeText(input);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
