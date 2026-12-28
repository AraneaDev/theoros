import { query, withTransaction } from './db.js';
import type { QueryResult } from 'pg';
import { createServiceLogger } from './utils/logger.js';

const log = createServiceLogger('migrate');

/** Signature for a migration's up function. */
export type MigrationFn = (queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>) => Promise<void>;

interface Migration {
  version: number;
  name: string;
  up: MigrationFn;
}

// Static migration registry — add new migrations here
import { up as up001 } from './migrations/001_initial_schema.js';
import { up as up002 } from './migrations/002_page_wireframes.js';
import { up as up003 } from './migrations/003_settings.js';
import { up as up004 } from './migrations/004_project_members.js';
import { up as up005 } from './migrations/005_user_columns.js';
import { up as up006 } from './migrations/006_jwt_revocation.js';
import { up as up007 } from './migrations/007_totp_encryption.js';
import { up as up008 } from './migrations/008_account_lockout.js';
import { up as up009 } from './migrations/009_performance_indexes.js';
import { up as up010 } from './migrations/010_api_key_rotation.js';
import { up as up011 } from './migrations/011_annotations.js';
import { up as up012 } from './migrations/012_query_optimization_indexes.js';
import { up as up013 } from './migrations/013_project_silence_threshold.js';
import { up as up014 } from './migrations/014_event_type_composite_index.js';
import { up as up015 } from './migrations/015_funnels_and_event_definitions.js';
import { up as up016 } from './migrations/016_daily_aggregates_and_indexes.js';
import { up as up017 } from './migrations/017_funnel_results_cache.js';
import { up as up018 } from './migrations/018_demo_project_flag.js';
import { up as up019 } from './migrations/019_goals.js';
import { up as up020 } from './migrations/020_events_partitioning.js';
import { up as up021 } from './migrations/021_webhooks.js';
import { up as up022 } from './migrations/022_increase_silence_threshold_default.js';
import { up as up023 } from './migrations/023_webhook_recovery.js';
import { up as up024 } from './migrations/024_invite_tokens.js';
import { up as up025 } from './migrations/025_filter_composite_indexes.js';
import { up as up026 } from './migrations/026_drop_funnel_results_cache.js';
import { up as up027 } from './migrations/027_drop_daily_aggregates.js';
import { up as up028 } from './migrations/028_country_code.js';
import { up as up029 } from './migrations/029_visitor_id.js';
import { up as up030 } from './migrations/030_webhook_type.js';
import { up as up031 } from './migrations/031_goal_target.js';
import { up as up032 } from './migrations/032_saved_views.js';
import { up as up033 } from './migrations/033_anomaly_config.js';
import { up as up034 } from './migrations/034_report_schedules.js';
import { up as up035 } from './migrations/035_annotation_category.js';
import { up as up036 } from './migrations/036_error_payload_indexes.js';
import { up as up037 } from './migrations/037_cascade_foreign_keys.js';
import { up as up038 } from './migrations/038_bug_reports.js';
import { up as up039 } from './migrations/039_source_maps.js';
import { up as up040 } from './migrations/040_fingerprint_rules.js';
import { up as up041 } from './migrations/041_bug_reports_filename.js';
import { up as up042 } from './migrations/042_system_logs.js';
import { up as up043 } from './migrations/043_drop_page_wireframes.js';

const ALL_MIGRATIONS: Migration[] = [
  { version: 1, name: 'initial_schema', up: up001 },
  { version: 2, name: 'page_wireframes', up: up002 },
  { version: 3, name: 'settings', up: up003 },
  { version: 4, name: 'project_members', up: up004 },
  { version: 5, name: 'user_columns', up: up005 },
  { version: 6, name: 'jwt_revocation', up: up006 },
  { version: 7, name: 'totp_encryption', up: up007 },
  { version: 8, name: 'account_lockout', up: up008 },
  { version: 9, name: 'performance_indexes', up: up009 },
  { version: 10, name: 'api_key_rotation', up: up010 },
  { version: 11, name: 'annotations', up: up011 },
  { version: 12, name: 'query_optimization_indexes', up: up012 },
  { version: 13, name: 'project_silence_threshold', up: up013 },
  { version: 14, name: 'event_type_composite_index', up: up014 },
  { version: 15, name: 'funnels_and_event_definitions', up: up015 },
  { version: 16, name: 'daily_aggregates_and_indexes', up: up016 },
  { version: 17, name: 'funnel_results_cache', up: up017 },
  { version: 18, name: 'demo_project_flag', up: up018 },
  { version: 19, name: 'goals', up: up019 },
  { version: 20, name: 'events_partitioning', up: up020 },
  { version: 21, name: 'webhooks', up: up021 },
  { version: 22, name: 'increase_silence_threshold_default', up: up022 },
  { version: 23, name: 'webhook_recovery', up: up023 },
  { version: 24, name: 'invite_tokens', up: up024 },
  { version: 25, name: 'filter_composite_indexes', up: up025 },
  { version: 26, name: 'drop_funnel_results_cache', up: up026 },
  { version: 27, name: 'drop_daily_aggregates', up: up027 },
  { version: 28, name: 'country_code', up: up028 },
  { version: 29, name: 'visitor_id', up: up029 },
  { version: 30, name: 'webhook_type', up: up030 },
  { version: 31, name: 'goal_target', up: up031 },
  { version: 32, name: 'saved_views', up: up032 },
  { version: 33, name: 'anomaly_config', up: up033 },
  { version: 34, name: 'report_schedules', up: up034 },
  { version: 35, name: 'annotation_category', up: up035 },
  { version: 36, name: 'error_payload_indexes', up: up036 },
  { version: 37, name: 'cascade_foreign_keys', up: up037 },
  { version: 38, name: 'bug_reports', up: up038 },
  { version: 39, name: 'source_maps', up: up039 },
  { version: 40, name: 'fingerprint_rules', up: up040 },
  { version: 41, name: 'bug_reports_filename', up: up041 },
  { version: 42, name: 'system_logs', up: up042 },
  { version: 43, name: 'drop_page_wireframes', up: up043 },
];

async function ensureMigrationsTable(): Promise<void> {
  await query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

async function getAppliedVersions(): Promise<Set<number>> {
  const result = await query('SELECT version FROM schema_migrations ORDER BY version');
  return new Set(result.rows.map((r: { version: number }) => r.version));
}

/** Run all pending database migrations and seed the admin user. */
async function runMigrations(): Promise<void> {
  try {
    await ensureMigrationsTable();
    const applied = await getAppliedVersions();
    const pending = ALL_MIGRATIONS.filter(m => !applied.has(m.version));

    if (pending.length === 0) {
      log.info({}, 'All migrations are up to date');
    } else {
      for (const migration of pending) {
        const label = `${String(migration.version).padStart(3, '0')}_${migration.name}`;
        log.info({ migration: label }, 'Running migration');

        await withTransaction(async (client) => {
          const clientQuery = (text: string, params?: unknown[]) => client.query(text, params);
          await migration.up(clientQuery);
          await clientQuery(
            'INSERT INTO schema_migrations (version, name) VALUES ($1, $2)',
            [migration.version, migration.name]
          );
        });
        log.info({ migration: label }, 'Migration applied');
      }
      log.info({ count: pending.length }, 'All pending migrations applied');
    }

    // Run seed after migrations
    const { seedAdmin } = await import('./seed.js');
    await seedAdmin();

    log.info({}, 'Migrations completed');
  } catch (error) {
    log.fatal({ err: error }, 'Migration failed');
    process.exit(1);
  }
}

export default runMigrations;
