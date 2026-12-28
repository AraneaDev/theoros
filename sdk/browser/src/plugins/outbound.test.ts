import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { OutboundPlugin } from './outbound';
import type { TrackerCore } from '../core';

function createMockTracker(overrides: Partial<TrackerCore> = {}): TrackerCore {
  return {
    track: vi.fn(),
    log: vi.fn(),
    isDuplicate: vi.fn().mockReturnValue(false),
    isPiiFiltered: vi.fn().mockReturnValue(true),
    isDestroyed: vi.fn().mockReturnValue(false),
    getConfig: vi.fn().mockReturnValue({}),
    ...overrides,
  } as unknown as TrackerCore;
}

describe('OutboundPlugin', () => {
  let plugin: OutboundPlugin;
  let tracker: TrackerCore;

  beforeEach(() => {
    document.body.innerHTML = '';
    tracker = createMockTracker();
    plugin = new OutboundPlugin();
    plugin.init(tracker);
  });

  afterEach(() => {
    plugin.destroy();
  });

  it('should track outbound link clicks', () => {
    const link = document.createElement('a');
    link.href = 'https://other-domain.com/page';
    link.innerText = 'Visit Other';
    document.body.appendChild(link);

    link.click();

    expect(tracker.track).toHaveBeenCalledWith('outbound', {
      url: 'https://other-domain.com/page',
      text: 'Visit Other',
      page: window.location.href,
    });
  });

  it('should skip internal links (same hostname)', () => {
    const link = document.createElement('a');
    link.href = window.location.origin + '/about';
    link.innerText = 'About';
    document.body.appendChild(link);

    link.click();

    expect(tracker.track).not.toHaveBeenCalled();
  });

  it('should skip relative links', () => {
    const link = document.createElement('a');
    link.href = '/contact';
    link.innerText = 'Contact';
    document.body.appendChild(link);

    link.click();

    expect(tracker.track).not.toHaveBeenCalled();
  });

  it('should skip mailto links', () => {
    const link = document.createElement('a');
    link.href = 'mailto:test@example.com';
    link.innerText = 'Email';
    document.body.appendChild(link);

    link.click();

    expect(tracker.track).not.toHaveBeenCalled();
  });

  it('should skip tel links', () => {
    const link = document.createElement('a');
    link.href = 'tel:+1234567890';
    link.innerText = 'Call';
    document.body.appendChild(link);

    link.click();

    expect(tracker.track).not.toHaveBeenCalled();
  });

  it('should handle clicks on child elements inside links', () => {
    const link = document.createElement('a');
    link.href = 'https://external-site.com';
    const span = document.createElement('span');
    span.textContent = 'Click here';
    link.appendChild(span);
    document.body.appendChild(link);

    span.click();

    expect(tracker.track).toHaveBeenCalledWith('outbound', expect.objectContaining({
      url: 'https://external-site.com/',
      text: 'Click here',
    }));
  });

  it('should PII-filter link text', () => {
    const link = document.createElement('a');
    link.href = 'https://other-domain.com';
    link.innerText = 'Enter your password here';
    document.body.appendChild(link);

    link.click();

    expect(tracker.track).toHaveBeenCalledWith('outbound', expect.objectContaining({
      text: '[PII_REDACTED]',
    }));
  });

  it('should not PII-filter normal text', () => {
    (tracker.isPiiFiltered as any).mockReturnValue(false);

    const link = document.createElement('a');
    link.href = 'https://other-domain.com';
    link.innerText = 'Enter your password here';
    document.body.appendChild(link);

    link.click();

    expect(tracker.track).toHaveBeenCalledWith('outbound', expect.objectContaining({
      text: 'Enter your password here',
    }));
  });

  it('should clean up on destroy', () => {
    plugin.destroy();

    const link = document.createElement('a');
    link.href = 'https://other-domain.com';
    link.innerText = 'External';
    document.body.appendChild(link);

    link.click();

    expect(tracker.track).not.toHaveBeenCalled();
  });

  it('should use aria-label as fallback text', () => {
    const link = document.createElement('a');
    link.href = 'https://other-domain.com';
    link.setAttribute('aria-label', 'Go to external site');
    document.body.appendChild(link);

    link.click();

    expect(tracker.track).toHaveBeenCalledWith('outbound', expect.objectContaining({
      text: 'Go to external site',
    }));
  });

  it('should not track clicks on non-link elements', () => {
    const div = document.createElement('div');
    div.innerText = 'Not a link';
    document.body.appendChild(div);

    div.click();

    expect(tracker.track).not.toHaveBeenCalled();
  });

  it('should handle invalid href gracefully', () => {
    const link = document.createElement('a');
    link.setAttribute('href', '');
    link.innerText = 'Bad link';
    document.body.appendChild(link);

    // Should not throw
    expect(() => link.click()).not.toThrow();
  });
});
