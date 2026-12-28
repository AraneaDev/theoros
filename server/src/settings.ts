/**
 * Application settings registry with DB-backed overrides.
 *
 * Each setting has a hardcoded default (optionally sourced from env vars).
 * Admins can override any setting at runtime via `updateSetting()`; the
 * override is persisted in the `settings` table and cached in-memory.
 * `getSetting()` returns the DB override if present, otherwise the default.
 *
 * Call `loadSettings()` once at startup (after migrations) to hydrate the cache.
 */
import { query } from './db.js';
import { createServiceLogger } from './utils/logger.js';

const log = createServiceLogger('settings');

export interface SettingDefinition {
  key: string;
  type: 'number' | 'boolean' | 'string';
  default: unknown;
  category: string;
  label: string;
  description: string;
  requiresRestart: boolean;
  validate?: (value: unknown) => string | null; // Returns error message or null
}

export interface SettingValue {
  key: string;
  value: unknown;
  default: unknown;
  type: string;
  category: string;
  label: string;
  description: string;
  requiresRestart: boolean;
  isDefault: boolean;
  updatedAt?: string;
}

// Settings registry: defines all known settings
const SETTINGS_REGISTRY: SettingDefinition[] = [
  {
    key: 'data_retention_days',
    type: 'number',
    default: Number.parseInt(process.env.DATA_RETENTION_DAYS || '90', 10),
    category: 'Data',
    label: 'Data Retention Days',
    description: 'Number of days to retain event data before cleanup',
    requiresRestart: false,
    validate: (v) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 7 || n > 365) return 'Must be between 7 and 365';
      return null;
    }
  },
  {
    key: 'session_timeout_hours',
    type: 'number',
    default: 8,
    category: 'Security',
    label: 'Session Timeout (hours)',
    description: 'JWT token expiration time in hours',
    requiresRestart: false,
    validate: (v) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 168) return 'Must be between 1 and 168';
      return null;
    }
  },
  {
    key: 'password_min_length',
    type: 'number',
    default: 12,
    category: 'Security',
    label: 'Minimum Password Length',
    description: 'Minimum number of characters required for passwords',
    requiresRestart: false,
    validate: (v) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 8 || n > 128) return 'Must be between 8 and 128';
      return null;
    }
  },
  {
    key: 'max_export_rows',
    type: 'number',
    default: 100000,
    category: 'Data',
    label: 'Max Export Rows',
    description: 'Maximum number of rows allowed in a single data export',
    requiresRestart: false,
    validate: (v) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1000 || n > 1000000) return 'Must be between 1,000 and 1,000,000';
      return null;
    }
  },
  {
    key: 'require_2fa',
    type: 'boolean',
    default: true,
    category: 'Security',
    label: 'Require 2FA',
    description: 'Require all users (except demo) to set up two-factor authentication',
    requiresRestart: false,
    validate: (v) => {
      if (typeof v !== 'boolean') return 'Must be a boolean';
      return null;
    }
  },
  {
    key: 'allow_registration',
    type: 'boolean',
    default: false,
    category: 'Security',
    label: 'Allow Public Registration',
    description: 'Allow anyone to create an account. When disabled, only admin-generated invite links work.',
    requiresRestart: false,
    validate: (v) => {
      if (typeof v !== 'boolean') return 'Must be a boolean';
      return null;
    }
  },
  {
    key: 'global_rate_limit',
    type: 'number',
    default: 100,
    category: 'Rate Limits',
    label: 'Global Rate Limit',
    description: 'Maximum requests per minute per IP (global)',
    requiresRestart: true,
    validate: (v) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 10 || n > 10000) return 'Must be between 10 and 10,000';
      return null;
    }
  },
  {
    key: 'ingest_rate_limit',
    type: 'number',
    default: 1000,
    category: 'Rate Limits',
    label: 'Ingest Rate Limit',
    description: 'Maximum events per minute per API key for ingestion',
    requiresRestart: true,
    validate: (v) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 100 || n > 100000) return 'Must be between 100 and 100,000';
      return null;
    }
  },
  {
    key: 'cache_enabled',
    type: 'boolean',
    default: true,
    category: 'Performance',
    label: 'Query Cache Enabled',
    description: 'Enable in-memory caching for stats queries',
    requiresRestart: false,
    validate: (v) => {
      if (typeof v !== 'boolean') return 'Must be a boolean';
      return null;
    }
  },
  {
    key: 'error_spike_threshold',
    type: 'number',
    default: 10,
    category: 'Alerts',
    label: 'Error Spike Threshold',
    description: 'Minimum number of errors in the spike window to trigger an alert',
    requiresRestart: false,
    validate: (v) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 10000) return 'Must be between 1 and 10,000';
      return null;
    }
  },
  {
    key: 'error_spike_window_minutes',
    type: 'number',
    default: 5,
    category: 'Alerts',
    label: 'Error Spike Window (minutes)',
    description: 'Time window in minutes to check for error spikes',
    requiresRestart: false,
    validate: (v) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 60) return 'Must be between 1 and 60';
      return null;
    }
  },
  {
    key: 'cache_max_entries',
    type: 'number',
    default: 1000,
    category: 'Performance',
    label: 'Cache Max Entries',
    description: 'Maximum number of cached query results',
    requiresRestart: false,
    validate: (v) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 100 || n > 50000) return 'Must be between 100 and 50,000';
      return null;
    }
  },
  {
    key: 'log_retention_days',
    type: 'number',
    default: 30,
    category: 'Logging',
    label: 'Log Retention Days',
    description: 'Number of days to retain system log entries before cleanup',
    requiresRestart: false,
    validate: (v) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 365) return 'Must be between 1 and 365';
      return null;
    }
  },
  {
    key: 'log_retention_max_rows',
    type: 'number',
    default: 100000,
    category: 'Logging',
    label: 'Max Log Rows',
    description: 'Maximum number of log entries to retain (excess oldest entries are purged)',
    requiresRestart: false,
    validate: (v) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1000 || n > 10000000) return 'Must be between 1,000 and 10,000,000';
      return null;
    }
  },
];

// In-memory cache of DB overrides
const cache = new Map<string, unknown>();

// Registry index for quick lookup
const registry = new Map<string, SettingDefinition>();
for (const def of SETTINGS_REGISTRY) {
  registry.set(def.key, def);
}

/**
 * Load settings from DB into cache. Called at startup after migrations.
 */
export async function loadSettings(): Promise<void> {
  try {
    const result = await query('SELECT key, value FROM settings');
    cache.clear();
    for (const row of result.rows) {
      if (registry.has(row.key)) {
        cache.set(row.key, row.value);
      }
    }
  } catch (error) {
    log.error({ err: error }, 'Failed to load settings from DB, using defaults');
  }
}

/**
 * Get the current effective value for a setting.
 * DB value wins over env var / hardcoded default.
 */
export function getSetting<T = unknown>(key: string): T {
  const def = registry.get(key);
  if (!def) throw new Error(`Unknown setting: ${key}`);

  if (cache.has(key)) {
    return cache.get(key) as T;
  }
  return def.default as T;
}

/**
 * Update a setting value. Validates, writes to DB, and updates cache.
 */
export async function updateSetting(key: string, value: unknown, userId?: string): Promise<SettingValue> {
  const def = registry.get(key);
  if (!def) throw new Error(`Unknown setting: ${key}`);

  // Type coercion
  let coerced = value;
  if (def.type === 'number') {
    coerced = Number(value);
    if (Number.isNaN(coerced as number)) throw new Error('Value must be a number');
  } else if (def.type === 'boolean' && typeof value === 'string') {
      coerced = value === 'true';
    }

  // Validate
  if (def.validate) {
    const err = def.validate(coerced);
    if (err) throw new Error(err);
  }

  // Upsert to DB
  await query(
    `INSERT INTO settings (key, value, updated_at, updated_by)
     VALUES ($1, $2, CURRENT_TIMESTAMP, $3)
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = CURRENT_TIMESTAMP, updated_by = $3`,
    [key, JSON.stringify(coerced), userId || null]
  );

  // Update cache
  cache.set(key, coerced);

  return getSettingInfo(key);
}

/**
 * Reset a setting to its default by removing the DB override.
 */
export async function resetSetting(key: string): Promise<SettingValue> {
  const def = registry.get(key);
  if (!def) throw new Error(`Unknown setting: ${key}`);

  await query('DELETE FROM settings WHERE key = $1', [key]);
  cache.delete(key);

  return getSettingInfo(key);
}

/**
 * Get full info about a single setting.
 */
function getSettingInfo(key: string): SettingValue {
  const def = registry.get(key)!;
  const hasOverride = cache.has(key);
  return {
    key: def.key,
    value: hasOverride ? cache.get(key) : def.default,
    default: def.default,
    type: def.type,
    category: def.category,
    label: def.label,
    description: def.description,
    requiresRestart: def.requiresRestart,
    isDefault: !hasOverride
  };
}

/**
 * Get all settings with their current values and metadata.
 */
export function getAllSettings(): SettingValue[] {
  return SETTINGS_REGISTRY.map(def => getSettingInfo(def.key));
}
