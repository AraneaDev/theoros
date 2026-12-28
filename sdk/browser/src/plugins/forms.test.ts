import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { FormsPlugin } from './forms';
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

describe('FormsPlugin', () => {
  let plugin: FormsPlugin;
  let tracker: TrackerCore;

  beforeEach(() => {
    document.body.innerHTML = '';
    tracker = createMockTracker();
    plugin = new FormsPlugin();
    plugin.init(tracker);
  });

  afterEach(() => {
    plugin.destroy();
  });

  it('should track input changes', () => {
    const input = document.createElement('input');
    input.type = 'text';
    input.name = 'username';
    input.id = 'user-input';
    document.body.appendChild(input);

    input.dispatchEvent(new Event('change', { bubbles: true }));

    expect(tracker.track).toHaveBeenCalledWith(
      'input',
      expect.objectContaining({
        tagName: 'INPUT',
        name: 'username',
        type: 'text',
      }),
      '#user-input'
    );
  });

  it('should skip password inputs with PII filter', () => {
    const input = document.createElement('input');
    input.type = 'password';
    input.name = 'pass';
    document.body.appendChild(input);

    input.dispatchEvent(new Event('change', { bubbles: true }));

    expect(tracker.track).not.toHaveBeenCalledWith('input', expect.anything(), expect.anything());
  });

  it('should skip PII field names', () => {
    const input = document.createElement('input');
    input.type = 'text';
    input.name = 'credit_card_number';
    document.body.appendChild(input);

    input.dispatchEvent(new Event('change', { bubbles: true }));

    expect(tracker.track).not.toHaveBeenCalledWith('input', expect.anything(), expect.anything());
  });

  it('should track form start on focusin', () => {
    const form = document.createElement('form');
    form.id = 'test-form';
    const input = document.createElement('input');
    input.type = 'text';
    form.appendChild(input);
    document.body.appendChild(form);

    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    expect(tracker.track).toHaveBeenCalledWith(
      'form',
      expect.objectContaining({
        formId: 'test-form',
        action: 'start',
      })
    );
  });

  it('should track form submit', () => {
    const form = document.createElement('form');
    form.id = 'submit-form';
    const input = document.createElement('input');
    form.appendChild(input);
    document.body.appendChild(form);

    form.dispatchEvent(new SubmitEvent('submit', { bubbles: true }));

    expect(tracker.track).toHaveBeenCalledWith(
      'form',
      expect.objectContaining({
        formId: 'submit-form',
        action: 'submit',
      })
    );
  });

  it('should not track form start twice for same form', () => {
    const form = document.createElement('form');
    const input1 = document.createElement('input');
    const input2 = document.createElement('input');
    form.appendChild(input1);
    form.appendChild(input2);
    document.body.appendChild(form);

    input1.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    input2.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    const formCalls = (tracker.track as any).mock.calls.filter(
      (c: any[]) => c[0] === 'form' && c[1]?.action === 'start'
    );
    expect(formCalls.length).toBe(1);
  });

  it('should ignore focusin on non-form fields', () => {
    const div = document.createElement('div');
    document.body.appendChild(div);

    div.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    const formCalls = (tracker.track as any).mock.calls.filter(
      (c: any[]) => c[0] === 'form'
    );
    expect(formCalls.length).toBe(0);
  });

  it('should ignore submit on non-form elements', () => {
    const div = document.createElement('div');
    document.body.appendChild(div);

    div.dispatchEvent(new SubmitEvent('submit', { bubbles: true }));

    const formCalls = (tracker.track as any).mock.calls.filter(
      (c: any[]) => c[0] === 'form'
    );
    expect(formCalls.length).toBe(0);
  });

  it('should clean up on destroy', () => {
    plugin.destroy();

    const input = document.createElement('input');
    input.type = 'text';
    input.name = 'test';
    document.body.appendChild(input);
    input.dispatchEvent(new Event('change', { bubbles: true }));

    expect(tracker.track).not.toHaveBeenCalled();
  });
});
