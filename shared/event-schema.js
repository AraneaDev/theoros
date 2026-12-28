/**
 * Shared Event Contract — SDK ↔ Server
 *
 * This file is the single source of truth for the event wire format.
 * Both SDK and server contract tests import it to verify compatibility.
 *
 * If you change an event shape in the SDK or server, update this file
 * first — the contract tests will tell you if anything is out of sync.
 */
// ─── Allowed event types ────────────────────────────────────────────
export const VALID_EVENT_TYPES = [
    'pageview', 'click', 'scroll', 'form', 'input', 'change',
    'focus', 'blur', 'submit', 'error', 'custom', 'unknown',
    'context', 'performance', 'outbound',
];
export const EVENT_PAYLOAD_SCHEMAS = {
    pageview: {
        required: { url: 'string' },
    },
    click: {
        required: {
            tagName: 'string',
            url: 'string',
        },
        optional: {
            id: 'string',
            className: 'string',
            text: 'string',
        },
    },
    input: {
        required: {
            tagName: 'string',
            url: 'string',
        },
        optional: {
            id: 'string',
            name: 'string',
            type: 'string',
        },
    },
    context: {
        required: {
            referrer: 'string',
            language: 'string',
            screenWidth: 'number',
            screenHeight: 'number',
            timezone: 'string',
        },
        optional: {
            utmSource: 'string',
            utmMedium: 'string',
            utmCampaign: 'string',
            utmTerm: 'string',
            utmContent: 'string',
            utmId: 'string',
        },
    },
    scroll: {
        required: {
            url: 'string',
            depth: 'number',
            maxDepth: 'number',
            viewportHeight: 'number',
            contentHeight: 'number',
        },
    },
    error: {
        required: {
            message: 'string',
            filename: 'string',
            lineno: 'number',
            colno: 'number',
            url: 'string',
        },
        optional: {
            stack: 'string', // nullable — checked separately
        },
    },
    performance: {
        required: {
            url: 'string',
        },
        optional: {
            loadTime: 'number',
            fcp: 'number',
            lcp: 'number',
            cls: 'number',
            inp: 'number',
        },
    },
    form: {
        required: {
            action: 'string',
            url: 'string',
            fieldCount: 'number',
        },
        optional: {
            formId: 'string',
            formName: 'string',
            timeToComplete: 'number',
        },
    },
    outbound: {
        required: {
            url: 'string',
            text: 'string',
            page: 'string',
        },
    },
};
// ─── Limits (must match server constants) ───────────────────────────
export const LIMITS = {
    MAX_EVENTS_PER_REQUEST: 100,
    MAX_SESSION_ID_LENGTH: 128,
    MAX_SELECTOR_LENGTH: 500,
    MAX_TYPE_LENGTH: 50,
    MAX_PAYLOAD_SIZE: 10 * 1024, // 10 KB
    SESSION_ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
};
// ─── Sample events for contract testing ─────────────────────────────
/** Returns a valid sample event for each type the SDK produces. */
export function getSampleEvents() {
    const ts = new Date().toISOString();
    return [
        {
            type: 'pageview',
            payload: { url: 'https://example.com/page' },
            selector: '',
            timestamp: ts,
        },
        {
            type: 'click',
            payload: {
                tagName: 'BUTTON', id: 'btn', className: 'primary',
                text: 'Click me', url: 'https://example.com',
            },
            selector: '#btn',
            timestamp: ts,
        },
        {
            type: 'input',
            payload: {
                tagName: 'INPUT', id: 'search', name: 'q',
                type: 'text', url: 'https://example.com',
            },
            selector: '#search',
            timestamp: ts,
        },
        {
            type: 'context',
            payload: {
                referrer: 'https://google.com', language: 'en-US',
                screenWidth: 1920, screenHeight: 1080,
                timezone: 'America/New_York',
                utmSource: 'google', utmMedium: 'cpc',
                utmCampaign: 'launch', utmTerm: null, utmContent: null, utmId: null,
            },
            selector: '',
            timestamp: ts,
        },
        {
            type: 'scroll',
            payload: {
                url: 'https://example.com', depth: 50, maxDepth: 50,
                viewportHeight: 900, contentHeight: 3000,
            },
            selector: '',
            timestamp: ts,
        },
        {
            type: 'error',
            payload: {
                message: 'TypeError: x is not a function',
                filename: 'app.js', lineno: 42, colno: 12,
                stack: 'TypeError: x is not a function\n    at app.js:42:12',
                url: 'https://example.com',
            },
            selector: '',
            timestamp: ts,
        },
        {
            type: 'performance',
            payload: {
                url: 'https://example.com',
                loadTime: 1200, fcp: 800, lcp: 1500, cls: 0.05, inp: 150,
            },
            selector: '',
            timestamp: ts,
        },
        {
            type: 'form',
            payload: {
                formId: 'login', formName: 'login-form',
                action: 'start', url: 'https://example.com',
                fieldCount: 3, timeToComplete: null,
            },
            selector: '',
            timestamp: ts,
        },
        {
            type: 'form',
            payload: {
                formId: 'login', formName: 'login-form',
                action: 'submit', url: 'https://example.com',
                fieldCount: 3, timeToComplete: 12500,
            },
            selector: '',
            timestamp: ts,
        },
        {
            type: 'outbound',
            payload: {
                url: 'https://external-site.com/page',
                text: 'Visit External Site',
                page: 'https://example.com',
            },
            selector: 'a.external-link',
            timestamp: ts,
        },
    ];
}
/** Returns events that should be rejected or normalised by the server. */
export function getInvalidEvents() {
    return [
        {
            event: 'not-an-object',
            reason: 'event is not an object',
        },
        {
            event: { type: 'pageview', payload: 'not-an-object', selector: '', timestamp: new Date().toISOString() },
            reason: 'payload is not an object',
        },
        {
            event: { type: 'pageview', selector: 123, payload: {}, timestamp: new Date().toISOString() },
            reason: 'selector is not a string',
        },
        {
            event: { type: 'pageview', payload: {}, selector: '', timestamp: 'not-a-date' },
            reason: 'timestamp is not valid ISO 8601',
        },
        {
            event: { type: 'pageview', payload: {}, selector: '', timestamp: '1900-01-01T00:00:00Z' },
            reason: 'timestamp is out of range (too old)',
        },
        {
            event: { type: 'pageview', payload: { data: 'x'.repeat(11000) }, selector: '', timestamp: new Date().toISOString() },
            reason: 'payload exceeds 10KB size limit',
        },
    ];
}
//# sourceMappingURL=event-schema.js.map