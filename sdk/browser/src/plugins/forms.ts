import type { TrackerPlugin } from '../plugin.js';
import type { TrackerCore } from '../core.js';
import { containsPII } from '../utils/pii.js';
import { getSelector } from '../utils/dom.js';

/**
 * Tracks form interactions: field changes ('input'), form start ('form' start), and submit ('form' submit).
 * Emits 'input' events for field changes and 'form' events for start/submit with time-to-complete.
 * Privacy: never captures field values; skips password/credit-card fields; PII-filters field names.
 */
export class FormsPlugin implements TrackerPlugin {
  public readonly name = 'forms';
  private tracker: TrackerCore | null = null;

  // Form tracking state
  private formStartTimes: Map<HTMLFormElement, number> = new Map();
  private trackedForms: WeakSet<HTMLFormElement> = new WeakSet();

  // Sensitive field types that should not be tracked
  private static readonly SENSITIVE_FIELD_TYPES = new Set([
    'password', 'credit-card', 'cc-number', 'cc-exp', 'cc-csc',
    'card-number', 'cvv', 'cvc', 'security-code'
  ]);

  private boundChange: ((e: Event) => void) | null = null;
  private boundFocusIn: ((e: FocusEvent) => void) | null = null;
  private boundSubmit: ((e: SubmitEvent) => void) | null = null;

  init(tracker: TrackerCore): void {
    this.tracker = tracker;

    this.boundChange = (e: Event) => this.handleChange(e);
    this.boundFocusIn = (e: FocusEvent) => this.handleFocusIn(e);
    this.boundSubmit = (e: SubmitEvent) => this.handleSubmit(e);

    // Input tracking (change events)
    document.addEventListener('change', this.boundChange, true);

    // Form tracking (focusin + submit)
    document.addEventListener('focusin', this.boundFocusIn, { capture: true, passive: true });
    document.addEventListener('submit', this.boundSubmit, true);

    tracker.log('Form tracking initialized');
  }

  destroy(): void {
    if (this.boundChange) {
      document.removeEventListener('change', this.boundChange, true);
      this.boundChange = null;
    }
    if (this.boundFocusIn) {
      document.removeEventListener('focusin', this.boundFocusIn, { capture: true } as EventListenerOptions);
      this.boundFocusIn = null;
    }
    if (this.boundSubmit) {
      document.removeEventListener('submit', this.boundSubmit, true);
      this.boundSubmit = null;
    }
    this.formStartTimes.clear();
    this.tracker = null;
  }

  private handleChange(e: Event) {
    if (!this.tracker) return;

    const target = e.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') {
      const selector = getSelector(target);

      // Debounce rapid changes on same element
      if (this.tracker.isDuplicate('input', selector)) return;

      const inputEl = target as HTMLInputElement;
      const fieldName = inputEl.name;
      const fieldId = target.id;
      const fieldType = inputEl.type;

      // Skip tracking password fields and PII-related inputs entirely if PII filtering is enabled
      if (this.tracker.isPiiFiltered() && (fieldType === 'password' || containsPII(fieldName) || containsPII(fieldId))) {
        this.tracker.log('Skipping PII input field:', fieldName || fieldId);
        return;
      }

      this.tracker.track('input', {
        tagName: target.tagName,
        id: fieldId,
        name: fieldName,
        type: fieldType,
        url: window.location.href
      }, selector);
    }
  }

  // Check if form contains sensitive fields (password, credit card, etc.)
  private formContainsSensitiveFields(form: HTMLFormElement): boolean {
    const inputs = form.querySelectorAll('input, textarea');
    for (const input of inputs) {
      const el = input as HTMLInputElement;
      const type = el.type?.toLowerCase();
      const autocomplete = el.autocomplete?.toLowerCase();
      const name = el.name?.toLowerCase() || '';
      const id = el.id?.toLowerCase() || '';

      // Check type
      if (type === 'password') return true;

      // Check autocomplete hints for credit card
      if (autocomplete && (
        autocomplete.includes('cc-') ||
        autocomplete.includes('credit') ||
        autocomplete.includes('card')
      )) return true;

      // Check name/id for credit card patterns
      if (containsPII(name) || containsPII(id)) return true;
      if (name.includes('card') || name.includes('cvv') || name.includes('cvc')) return true;
      if (id.includes('card') || id.includes('cvv') || id.includes('cvc')) return true;
    }
    return false;
  }

  private handleFocusIn(e: FocusEvent) {
    if (!this.tracker) return;

    const target = e.target as HTMLElement;

    // Check if focus is on a form field
    if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

    // Find parent form
    const form = target.closest('form');
    if (!form || this.trackedForms.has(form)) return;

    // Skip forms with sensitive fields (password, credit card, etc.)
    if (this.tracker.isPiiFiltered() && this.formContainsSensitiveFields(form)) {
      this.tracker.log('Skipping sensitive form:', form.id || form.getAttribute('name') || 'unnamed');
      this.trackedForms.add(form); // Mark as tracked to prevent re-checking
      return;
    }

    // Mark form as started
    this.trackedForms.add(form);
    this.formStartTimes.set(form, Date.now());

    const fieldCount = form.querySelectorAll('input, textarea, select').length;

    this.tracker.track('form', {
      formId: form.id || null,
      formName: form.getAttribute('name') || null,
      action: 'start',
      url: window.location.href,
      fieldCount,
      timeToComplete: null
    });

    this.tracker.log('Form start tracked:', form.id || form.getAttribute('name') || 'unnamed');
  }

  private handleSubmit(e: SubmitEvent) {
    if (!this.tracker) return;

    const form = e.target as HTMLFormElement;
    if (!form || form.tagName !== 'FORM') return;

    const startTime = this.formStartTimes.get(form);
    const timeToComplete = startTime ? Date.now() - startTime : null;
    const fieldCount = form.querySelectorAll('input, textarea, select').length;

    this.tracker.track('form', {
      formId: form.id || null,
      formName: form.getAttribute('name') || null,
      action: 'submit',
      url: window.location.href,
      fieldCount,
      timeToComplete
    });

    // Clean up
    this.formStartTimes.delete(form);

    this.tracker.log('Form submit tracked:', form.id || form.getAttribute('name') || 'unnamed');
  }
}
