/**
 * Shared Event Contract — SDK ↔ Server
 *
 * This file is the single source of truth for the event wire format.
 * Both SDK and server contract tests import it to verify compatibility.
 *
 * If you change an event shape in the SDK or server, update this file
 * first — the contract tests will tell you if anything is out of sync.
 */
/** A single event as queued by the SDK before batching. */
export interface WireEvent {
    type: string;
    payload: Record<string, unknown>;
    selector: string;
    timestamp: string;
}
/** The top-level request body sent to POST /ingest. */
export interface IngestRequest {
    sessionId: string;
    events: WireEvent[];
}
export declare const VALID_EVENT_TYPES: readonly ["pageview", "click", "scroll", "form", "input", "change", "focus", "blur", "submit", "error", "custom", "unknown", "context", "performance", "outbound"];
export type ValidEventType = typeof VALID_EVENT_TYPES[number];
type FieldSpec = {
    required: Record<string, string>;
    optional?: Record<string, string>;
};
export declare const EVENT_PAYLOAD_SCHEMAS: Partial<Record<ValidEventType, FieldSpec>>;
export declare const LIMITS: {
    MAX_EVENTS_PER_REQUEST: number;
    MAX_SESSION_ID_LENGTH: number;
    MAX_SELECTOR_LENGTH: number;
    MAX_TYPE_LENGTH: number;
    MAX_PAYLOAD_SIZE: number;
    SESSION_ID_PATTERN: RegExp;
};
/** Returns a valid sample event for each type the SDK produces. */
export declare function getSampleEvents(): WireEvent[];
/** Returns events that should be rejected or normalised by the server. */
export declare function getInvalidEvents(): Array<{
    event: Record<string, unknown>;
    reason: string;
}>;
export {};
//# sourceMappingURL=event-schema.d.ts.map