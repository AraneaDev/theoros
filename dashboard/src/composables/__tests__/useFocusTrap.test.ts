import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ref, nextTick } from 'vue';
import { useFocusTrap } from '../useFocusTrap';

function createContainer(...elements: HTMLElement[]): HTMLElement {
  const container = document.createElement('div');
  elements.forEach(el => container.appendChild(el));
  document.body.append(container);
  return container;
}

function createButton(label: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.textContent = label;
  // jsdom doesn't set offsetParent by default; stub it so getFocusable() filter passes
  Object.defineProperty(btn, 'offsetParent', { value: document.body, configurable: true });
  return btn;
}

describe('useFocusTrap', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('activate focuses first focusable element', async () => {
    const btn1 = createButton('First');
    const btn2 = createButton('Second');
    const container = createContainer(btn1, btn2);
    const containerRef = ref<HTMLElement | null>(container);

    const { activate, deactivate } = useFocusTrap(containerRef);
    activate();
    await nextTick();

    expect(document.activeElement).toBe(btn1);
    deactivate();
  });

  it('deactivate restores previously focused element', async () => {
    const outerBtn = createButton('Outer');
    document.body.append(outerBtn);
    outerBtn.focus();
    expect(document.activeElement).toBe(outerBtn);

    const btn1 = createButton('Inner');
    const container = createContainer(btn1);
    const containerRef = ref<HTMLElement | null>(container);

    const { activate, deactivate } = useFocusTrap(containerRef);
    activate();
    await nextTick();
    expect(document.activeElement).toBe(btn1);

    deactivate();
    expect(document.activeElement).toBe(outerBtn);
  });

  it('Tab on last element cycles to first', async () => {
    const btn1 = createButton('First');
    const btn2 = createButton('Second');
    const btn3 = createButton('Third');
    const container = createContainer(btn1, btn2, btn3);
    const containerRef = ref<HTMLElement | null>(container);

    const { activate, deactivate } = useFocusTrap(containerRef);
    activate();
    await nextTick();

    // Focus the last element
    btn3.focus();
    expect(document.activeElement).toBe(btn3);

    // Simulate Tab keydown on the container
    const tabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: false,
      bubbles: true,
      cancelable: true,
    });
    const preventSpy = vi.spyOn(tabEvent, 'preventDefault');
    container.dispatchEvent(tabEvent);

    expect(preventSpy).toHaveBeenCalled();
    expect(document.activeElement).toBe(btn1);

    deactivate();
  });

  it('Shift+Tab on first element cycles to last', async () => {
    const btn1 = createButton('First');
    const btn2 = createButton('Second');
    const btn3 = createButton('Third');
    const container = createContainer(btn1, btn2, btn3);
    const containerRef = ref<HTMLElement | null>(container);

    const { activate, deactivate } = useFocusTrap(containerRef);
    activate();
    await nextTick();

    // First element should already be focused
    expect(document.activeElement).toBe(btn1);

    const shiftTabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    const preventSpy = vi.spyOn(shiftTabEvent, 'preventDefault');
    container.dispatchEvent(shiftTabEvent);

    expect(preventSpy).toHaveBeenCalled();
    expect(document.activeElement).toBe(btn3);

    deactivate();
  });

  it('non-Tab keys are not intercepted', async () => {
    const btn1 = createButton('First');
    const btn2 = createButton('Second');
    const container = createContainer(btn1, btn2);
    const containerRef = ref<HTMLElement | null>(container);

    const { activate, deactivate } = useFocusTrap(containerRef);
    activate();
    await nextTick();

    btn2.focus();

    const enterEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    const preventSpy = vi.spyOn(enterEvent, 'preventDefault');
    container.dispatchEvent(enterEvent);

    expect(preventSpy).not.toHaveBeenCalled();
    // Focus should not have changed
    expect(document.activeElement).toBe(btn2);

    deactivate();
  });

  it('works correctly when container has no focusable elements', async () => {
    const container = document.createElement('div');
    const span = document.createElement('span');
    span.textContent = 'Not focusable';
    container.append(span);
    document.body.append(container);
    const containerRef = ref<HTMLElement | null>(container);

    const { activate, deactivate } = useFocusTrap(containerRef);

    // Should not throw
    activate();
    await nextTick();

    // Tab should not throw or change anything
    const tabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    const preventSpy = vi.spyOn(tabEvent, 'preventDefault');
    container.dispatchEvent(tabEvent);

    expect(preventSpy).not.toHaveBeenCalled();

    deactivate();
  });
});
