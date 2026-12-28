import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ClickPlugin } from './clicks';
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

describe('ClickPlugin', () => {
  let plugin: ClickPlugin;
  let tracker: TrackerCore;

  beforeEach(() => {
    document.body.innerHTML = '';
    tracker = createMockTracker();
    plugin = new ClickPlugin();
    plugin.init(tracker);
  });

  afterEach(() => {
    plugin.destroy();
  });

  it('should track button clicks', () => {
    const btn = document.createElement('button');
    btn.id = 'test-btn';
    btn.innerText = 'Click me';
    document.body.appendChild(btn);

    btn.click();

    expect(tracker.track).toHaveBeenCalledWith(
      'click',
      expect.objectContaining({
        tagName: 'BUTTON',
        id: 'test-btn',
        text: 'Click me',
      }),
      '#test-btn'
    );
  });

  it('should track link clicks', () => {
    const link = document.createElement('a');
    link.href = '#test';
    link.id = 'test-link';
    link.innerText = 'Link';
    document.body.appendChild(link);

    link.click();

    expect(tracker.track).toHaveBeenCalledWith(
      'click',
      expect.objectContaining({ tagName: 'A' }),
      '#test-link'
    );
  });

  it('should track role=button clicks', () => {
    const div = document.createElement('div');
    div.setAttribute('role', 'button');
    div.id = 'role-btn';
    div.innerText = 'Custom Button';
    document.body.appendChild(div);

    div.click();

    expect(tracker.track).toHaveBeenCalledWith(
      'click',
      expect.objectContaining({ tagName: 'DIV', text: 'Custom Button' }),
      '#role-btn'
    );
  });

  it('should not track clicks on non-interactive elements', () => {
    const div = document.createElement('div');
    div.innerText = 'Not a button';
    document.body.appendChild(div);

    div.click();

    expect(tracker.track).not.toHaveBeenCalledWith('click', expect.anything(), expect.anything());
  });

  it('should debounce rapid clicks', () => {
    (tracker.isDuplicate as any).mockReturnValue(true);

    const btn = document.createElement('button');
    btn.id = 'dup-btn';
    document.body.appendChild(btn);

    btn.click();

    expect(tracker.track).not.toHaveBeenCalled();
  });

  it('should redact PII from button text', () => {
    const btn = document.createElement('button');
    btn.id = 'pii-btn';
    btn.innerText = 'Enter your password here';
    document.body.appendChild(btn);

    btn.click();

    expect(tracker.track).toHaveBeenCalledWith(
      'click',
      expect.objectContaining({ text: '[PII_REDACTED]' }),
      '#pii-btn'
    );
  });

  it('should not redact normal text', () => {
    const btn = document.createElement('button');
    btn.id = 'normal-btn';
    btn.innerText = 'Submit';
    document.body.appendChild(btn);

    btn.click();

    expect(tracker.track).toHaveBeenCalledWith(
      'click',
      expect.objectContaining({ text: 'Submit' }),
      '#normal-btn'
    );
  });

  it('should clean up on destroy', () => {
    plugin.destroy();

    const btn = document.createElement('button');
    btn.id = 'after-destroy';
    document.body.appendChild(btn);
    btn.click();

    expect(tracker.track).not.toHaveBeenCalled();
  });
});
