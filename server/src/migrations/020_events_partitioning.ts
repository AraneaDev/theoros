import type { QueryResult } from 'pg';

/**
 * Migration 020: Convert events table to monthly range partitions on created_at.
 *
 * Strategy:
 *   1. Create a new partitioned table `events_partitioned` with identical columns.
 *   2. Scan existing data to determine min/max created_at and create monthly partitions.
 *   3. Create partitions for current month and next month.
 *   4. Copy data from `events` to `events_partitioned` in batches.
 *   5. Rename `events` -> `events_old`, `events_partitioned` -> `events`.
 *   6. Recreate all indexes on the new partitioned parent table.
 *
 * Notes:
 *   - Partitioned tables cannot have a PK that excludes the partition key.
 *     We use a composite UNIQUE constraint on (id, created_at) instead of a PK.
 *   - No foreign keys reference events(id), so we only need the outgoing FK
 *     to projects(id) on each partition (PostgreSQL propagates parent-defined
 *     FKs to partitions automatically in PG 12+).
 *   - The migration is safe for empty databases (no existing data to migrate).
 */
export async function up(
  queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>
): Promise<void> {
  // ── 0. Guard: if events is already partitioned, skip ─────────────
  const partCheck = await queryFn(`
    SELECT c.relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relname = 'events' AND n.nspname = 'public'
  `);
  if (partCheck.rows.length > 0 && partCheck.rows[0]!.relkind === 'p') {
    // Already a partitioned table — nothing to do
    return;
  }

  // ── 1. Create the partitioned parent table ───────────────────────
  await queryFn(`
    CREATE TABLE events_partitioned (
      id UUID DEFAULT uuid_generate_v4(),
      project_id UUID REFERENCES projects(id),
      session_id VARCHAR(255),
      event_type VARCHAR(50),
      element_selector TEXT,
      payload JSONB,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    ) PARTITION BY RANGE (created_at)
  `);

  // ── 2. Create partitions for existing data ───────────────────────
  const rangeResult = await queryFn(`
    SELECT
      date_trunc('month', MIN(created_at)) AS min_month,
      date_trunc('month', MAX(created_at)) AS max_month,
      COUNT(*) AS total_rows
    FROM events
  `);

  const minMonth: Date | null = rangeResult.rows[0]?.min_month ?? null;
  const maxMonth: Date | null = rangeResult.rows[0]?.max_month ?? null;
  const totalRows: number = Number.parseInt(rangeResult.rows[0]?.total_rows ?? '0', 10);

  // Current month and next month (always create these)
  const now = new Date();
  const currentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

  // Build set of months that need partitions
  const monthsToCreate = new Set<string>();

  // Always add current and next month
  monthsToCreate.add(currentMonth.toISOString());
  monthsToCreate.add(nextMonth.toISOString());

  // Add months covering existing data range
  if (minMonth && maxMonth) {
    const cursor = new Date(minMonth);
    // maxMonth is the truncated month of the max date; we need to include
    // the partition that covers it, so iterate up to and including it.
    const lastNeeded = new Date(maxMonth);
    while (cursor <= lastNeeded) {
      monthsToCreate.add(new Date(cursor).toISOString());
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
  }

  // Sort months chronologically and create partitions
  const sortedMonths = [...monthsToCreate]
    .map(iso => new Date(iso))
    .sort((a, b) => a.getTime() - b.getTime());

  for (const monthStart of sortedMonths) {
    const monthEnd = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1));
    const partName = `events_${monthStart.getUTCFullYear()}_${String(monthStart.getUTCMonth() + 1).padStart(2, '0')}`;

    // Use IF NOT EXISTS-style: check pg_class first (CREATE TABLE .. PARTITION OF has no IF NOT EXISTS)
    const exists = await queryFn(`
      SELECT 1 FROM pg_class WHERE relname = $1
    `, [partName]);

    if (exists.rows.length === 0) {
      await queryFn(`
        CREATE TABLE ${partName} PARTITION OF events_partitioned
        FOR VALUES FROM ('${monthStart.toISOString()}') TO ('${monthEnd.toISOString()}')
      `);
    }
  }

  // ── 3. Copy data in batches ──────────────────────────────────────
  if (totalRows > 0) {
    const BATCH_SIZE = 10000;
    let copied = 0;

    while (copied < totalRows) {
      const result = await queryFn(`
        INSERT INTO events_partitioned (id, project_id, session_id, event_type, element_selector, payload, created_at)
        SELECT id, project_id, session_id, event_type, element_selector, payload, created_at
        FROM events
        ORDER BY created_at, id
        OFFSET $1 LIMIT $2
      `, [copied, BATCH_SIZE]);

      const inserted = result.rowCount ?? 0;
      if (inserted === 0) break; // No more rows
      copied += inserted;
    }
  }

  // ── 4. Swap tables ───────────────────────────────────────────────
  await queryFn(`ALTER TABLE events RENAME TO events_old`);
  await queryFn(`ALTER TABLE events_partitioned RENAME TO events`);

  // Rename partitions to match new parent name convention (they still reference events_partitioned internally)
  // Note: partition attachment is by OID, so renaming parent is fine.

  // ── 5. Recreate indexes on the partitioned parent ────────────────
  // Indexes defined on a partitioned parent are automatically created on each partition.
  // From migration 001:
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_id ON events(project_id)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_created_at ON events(created_at)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_session_id ON events(session_id)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_created ON events(project_id, created_at DESC)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_payload_url ON events((payload->>'url'))`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_event_type ON events(event_type)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_session_created ON events(session_id, created_at DESC)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_click_url ON events(project_id, (payload->>'url')) WHERE event_type = 'click'`);

  // From migration 002:
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_context ON events(project_id, session_id) WHERE event_type IN ('pageview', 'context')`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_scroll ON events(project_id, (payload->>'url')) WHERE event_type = 'scroll'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_form ON events(project_id, session_id) WHERE event_type = 'form'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_referrer ON events(project_id) WHERE event_type = 'context'`);

  // From migration 009:
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_event_type ON events(project_id, event_type)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_pageview ON events(project_id, created_at) WHERE event_type = 'pageview'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_performance ON events(project_id, created_at) WHERE event_type = 'performance'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_context ON events(project_id, session_id) WHERE event_type = 'context'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_error ON events(project_id, created_at) WHERE event_type = 'error'`);

  // From migration 012:
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_created_at ON events(project_id, created_at)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_scroll ON events(project_id, created_at) WHERE event_type = 'scroll'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_click ON events(project_id, created_at) WHERE event_type = 'click'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_form ON events(project_id, created_at) WHERE event_type = 'form'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_session_created ON events(project_id, session_id, created_at)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_payload_url_project ON events(project_id, (payload->>'url')) WHERE event_type = 'pageview'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_context_referrer ON events(project_id, (payload->>'referrer')) WHERE event_type = 'context'`);

  // From migration 014:
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_type_created ON events(project_id, event_type, created_at)`);

  // From migration 016:
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_custom_payload_gin ON events USING gin(payload jsonb_path_ops) WHERE event_type = 'custom'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_session_type_created ON events(session_id, event_type, created_at)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_context_timezone ON events(project_id, (payload->>'timezone')) WHERE event_type = 'context' AND payload->>'timezone' IS NOT NULL`);

  // ── 6. Add unique constraint on (id, created_at) ─────────────────
  // This replaces the PRIMARY KEY which can't exist without the partition key.
  await queryFn(`CREATE UNIQUE INDEX IF NOT EXISTS idx_events_id_created_at ON events(id, created_at)`);

  // ── 7. Clean up old table ────────────────────────────────────────
  // Keep events_old for safety; it can be dropped manually after verification.
  // Add a comment so operators know it's safe to drop.
  await queryFn(`COMMENT ON TABLE events_old IS 'Pre-partitioning backup of events table. Safe to DROP after verifying partitioned table works correctly.'`);
}

/**
 * Down migration: revert partitioned events back to the monolithic table.
 *
 * Strategy: rename events (partitioned) -> events_partitioned,
 * rename events_old -> events (restoring the original monolithic table).
 */
export async function down(
  queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>
): Promise<void> {
  // Check if events_old exists (it should if up migration ran)
  const oldExists = await queryFn(`
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relname = 'events_old' AND n.nspname = 'public'
  `);

  if (oldExists.rows.length === 0) {
    throw new Error('Cannot revert: events_old table does not exist. The pre-partitioning backup may have been dropped.');
  }

  await queryFn(`ALTER TABLE events RENAME TO events_partitioned`);
  await queryFn(`ALTER TABLE events_old RENAME TO events`);
}
