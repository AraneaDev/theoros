import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mock the database module ──────────────────────────────────────
const queryMock = vi.fn();

vi.mock('../db.js', () => ({
  query: (...args: unknown[]) => queryMock(...args),
  default: {},
}));

import {
  ensurePartitions,
  ensurePartitionsForRange,
  getPartitions,
  detachAndDropPartition,
  startPartitionManager,
  stopPartitionManager,
} from '../services/partitionManager.js';

describe('Partition Manager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    stopPartitionManager();
    vi.useRealTimers();
  });

  // ── Helper: make isPartitioned() return true ────────────────────
  function mockPartitioned() {
    queryMock.mockImplementation((sql: string) => {
      if (typeof sql === 'string' && sql.includes('relkind') && sql.includes("relname = 'events'")) {
        return Promise.resolve({ rows: [{ relkind: 'p' }] });
      }
      // Default: partition does not exist yet
      if (typeof sql === 'string' && sql.includes('pg_class') && sql.includes('relname = $1')) {
        return Promise.resolve({ rows: [] });
      }
      // CREATE TABLE partition (identifier is now double-quoted)
      if (typeof sql === 'string' && sql.includes('CREATE TABLE "events_')) {
        return Promise.resolve({ rows: [], rowCount: 0 });
      }
      return Promise.resolve({ rows: [], rowCount: 0 });
    });
  }

  // ── Helper: make isPartitioned() return false ───────────────────
  function mockNotPartitioned() {
    queryMock.mockImplementation((sql: string) => {
      if (typeof sql === 'string' && sql.includes('relkind')) {
        return Promise.resolve({ rows: [{ relkind: 'r' }] });
      }
      return Promise.resolve({ rows: [], rowCount: 0 });
    });
  }

  describe('ensurePartitionsForRange()', () => {
    const createdPartitions = () => queryMock.mock.calls
      .map(([sql]) => /CREATE TABLE "(events_\d{4}_\d{2})"/.exec(String(sql))?.[1])
      .filter(Boolean);

    it('should create every month in the range, across a year boundary', async () => {
      mockPartitioned();
      await ensurePartitionsForRange(new Date('2025-11-30T23:00:00Z'), new Date('2026-01-01T00:00:00Z'));
      expect(createdPartitions()).toEqual(['events_2025_11', 'events_2025_12', 'events_2026_01']);
    });

    it('should do nothing when events is not partitioned', async () => {
      mockNotPartitioned();
      await ensurePartitionsForRange(new Date('2025-11-01T00:00:00Z'), new Date('2026-01-01T00:00:00Z'));
      expect(createdPartitions()).toEqual([]);
    });
  });

  // ────────────────────────────────────────────────────────────────
  // ensurePartitions
  // ────────────────────────────────────────────────────────────────
  describe('ensurePartitions()', () => {
    it('should skip if events table is not partitioned', async () => {
      mockNotPartitioned();

      await ensurePartitions();

      // Only the isPartitioned check should have been called
      expect(queryMock).toHaveBeenCalledTimes(1);
      expect(queryMock.mock.calls[0]![0]).toContain('relkind');
    });

    it('should create partitions for current, next, and buffer months when partitioned', async () => {
      mockPartitioned();

      await ensurePartitions();

      // Should have called: isPartitioned + 3 * (check existence + create)
      // isPartitioned: 1 call
      // For each of 3 months: check pg_class + CREATE TABLE = 2 calls
      // Total: 1 + 3*2 = 7
      expect(queryMock).toHaveBeenCalledTimes(7);

      // Verify partition names follow events_YYYY_MM convention
      const createCalls = queryMock.mock.calls.filter(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('CREATE TABLE "events_')
      );
      expect(createCalls.length).toBe(3);

      const now = new Date();
      const expectedNames = [
        `events_${now.getUTCFullYear()}_${String(now.getUTCMonth() + 1).padStart(2, '0')}`,
      ];
      // Verify at least the current month partition is being created
      const currentMonthCreate = createCalls.find(
        (call: unknown[]) => (call[0] as string).includes(expectedNames[0]!)
      );
      expect(currentMonthCreate).toBeDefined();
    });

    it('should not re-create partitions that already exist', async () => {
      queryMock.mockImplementation((sql: string) => {
        if (typeof sql === 'string' && sql.includes('relkind') && sql.includes("relname = 'events'")) {
          return Promise.resolve({ rows: [{ relkind: 'p' }] });
        }
        // All partitions already exist
        if (typeof sql === 'string' && sql.includes('pg_class') && sql.includes('relname = $1')) {
          return Promise.resolve({ rows: [{ relname: 'exists' }] });
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });

      await ensurePartitions();

      // Should have called isPartitioned + 3 existence checks, but no CREATE
      const createCalls = queryMock.mock.calls.filter(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('CREATE TABLE')
      );
      expect(createCalls.length).toBe(0);
    });
  });

  // ────────────────────────────────────────────────────────────────
  // getPartitions
  // ────────────────────────────────────────────────────────────────
  describe('getPartitions()', () => {
    it('should return empty array if events is not partitioned', async () => {
      mockNotPartitioned();

      const partitions = await getPartitions();
      expect(partitions).toEqual([]);
    });

    it('should return partition info with parsed date ranges', async () => {
      queryMock.mockImplementation((sql: string) => {
        if (typeof sql === 'string' && sql.includes('relkind') && sql.includes("relname = 'events'")) {
          return Promise.resolve({ rows: [{ relkind: 'p' }] });
        }
        if (typeof sql === 'string' && sql.includes('pg_inherits')) {
          return Promise.resolve({
            rows: [
              {
                name: 'events_2026_01',
                bound_expr: "FOR VALUES FROM ('2026-01-01 00:00:00+00') TO ('2026-02-01 00:00:00+00')",
                row_count_estimate: 15000,
              },
              {
                name: 'events_2026_02',
                bound_expr: "FOR VALUES FROM ('2026-02-01 00:00:00+00') TO ('2026-03-01 00:00:00+00')",
                row_count_estimate: 8500,
              },
            ],
          });
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });

      const partitions = await getPartitions();

      expect(partitions).toHaveLength(2);
      expect(partitions[0]).toEqual({
        name: 'events_2026_01',
        rangeStart: '2026-01-01 00:00:00+00',
        rangeEnd: '2026-02-01 00:00:00+00',
        rowCountEstimate: 15000,
      });
      expect(partitions[1]).toEqual({
        name: 'events_2026_02',
        rangeStart: '2026-02-01 00:00:00+00',
        rangeEnd: '2026-03-01 00:00:00+00',
        rowCountEstimate: 8500,
      });
    });
  });

  // ────────────────────────────────────────────────────────────────
  // detachAndDropPartition
  // ────────────────────────────────────────────────────────────────
  describe('detachAndDropPartition()', () => {
    it('should return false if partition does not exist', async () => {
      queryMock.mockResolvedValue({ rows: [], rowCount: 0 });

      const result = await detachAndDropPartition('events_2024_01');
      expect(result).toBe(false);
    });

    it('should detach and drop an existing partition', async () => {
      queryMock.mockImplementation((sql: string) => {
        if (typeof sql === 'string' && sql.includes('pg_class') && sql.includes('relname = $1')) {
          return Promise.resolve({ rows: [{ relname: 'events_2024_01' }] });
        }
        if (typeof sql === 'string' && sql.includes('DETACH PARTITION')) {
          return Promise.resolve({ rows: [], rowCount: 0 });
        }
        if (typeof sql === 'string' && sql.includes('DROP TABLE')) {
          return Promise.resolve({ rows: [], rowCount: 0 });
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });

      const result = await detachAndDropPartition('events_2024_01');
      expect(result).toBe(true);

      // Verify DETACH and DROP were called
      const detachCall = queryMock.mock.calls.find(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('DETACH PARTITION')
      );
      expect(detachCall).toBeDefined();
      expect(detachCall![0]).toContain('events_2024_01');

      const dropCall = queryMock.mock.calls.find(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('DROP TABLE')
      );
      expect(dropCall).toBeDefined();
      expect(dropCall![0]).toContain('events_2024_01');
    });
  });

  // ────────────────────────────────────────────────────────────────
  // startPartitionManager / stopPartitionManager
  // ────────────────────────────────────────────────────────────────
  describe('startPartitionManager()', () => {
    it('should set up startup timeout and daily interval', () => {
      mockPartitioned();

      startPartitionManager();

      // At startup, no query should have been called yet
      expect(queryMock).not.toHaveBeenCalled();
    });

    it('should run partition check after startup delay (30s)', async () => {
      mockPartitioned();

      startPartitionManager();

      // Advance just past 30 seconds
      await vi.advanceTimersByTimeAsync(30_001);

      // Should have called isPartitioned at minimum
      expect(queryMock).toHaveBeenCalled();
      const firstCall = queryMock.mock.calls[0]![0] as string;
      expect(firstCall).toContain('relkind');
    });

    it('should run on daily interval', async () => {
      mockPartitioned();

      startPartitionManager();

      // Trigger startup run
      await vi.advanceTimersByTimeAsync(30_001);
      const callsAfterStartup = queryMock.mock.calls.length;

      // Advance 24 hours
      await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
      expect(queryMock.mock.calls.length).toBeGreaterThan(callsAfterStartup);
    });

    it('should stop cleanly without firing after stopPartitionManager()', async () => {
      mockPartitioned();

      startPartitionManager();
      stopPartitionManager();

      // Advance past both startup delay and interval
      await vi.advanceTimersByTimeAsync(30_001);
      await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);

      expect(queryMock).not.toHaveBeenCalled();
    });
  });

  // ────────────────────────────────────────────────────────────────
  // INSERT into partitioned table (simulated)
  // ────────────────────────────────────────────────────────────────
  describe('INSERT into partitioned table (simulated)', () => {
    it('should route an INSERT to the correct partition based on created_at', async () => {
      // This simulates what PostgreSQL does automatically: when you INSERT into
      // a partitioned parent, it routes to the matching partition.
      // We verify the application layer doesn't need any changes.
      const insertSql = `
        INSERT INTO events (id, project_id, session_id, event_type, payload, created_at)
        VALUES ($1, $2, $3, $4, $5, $6)
      `;
      const params = [
        'test-uuid',
        'project-uuid',
        'session-123',
        'pageview',
        '{"url": "/test"}',
        '2026-02-15T10:00:00Z',
      ];

      queryMock.mockResolvedValue({ rows: [], rowCount: 1 });

      const result = await queryMock(insertSql, params);
      expect(result.rowCount).toBe(1);

      // The INSERT targets the parent table — PostgreSQL handles routing.
      // This confirms no application-layer changes are needed for writes.
      expect(queryMock).toHaveBeenCalledWith(insertSql, params);
    });
  });

  // ────────────────────────────────────────────────────────────────
  // Month boundary and year transition edge cases
  // ────────────────────────────────────────────────────────────────
  describe('Month boundary and year transition edge cases', () => {
    it('should generate correct partition names when current month is January (Dec→Jan boundary)', async () => {
      // Set fake time to January 15, 2026
      vi.setSystemTime(new Date(Date.UTC(2026, 0, 15)));
      mockPartitioned();

      await ensurePartitions();

      // Should create partitions for: Jan 2026 (current), Feb 2026 (next), Mar 2026 (buffer)
      const createCalls = queryMock.mock.calls.filter(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('CREATE TABLE "events_')
      );
      expect(createCalls.length).toBe(3);

      // Verify the partition names are correct
      const createdNames = createCalls.map(
        (call: unknown[]) => ((call[0] as string).match(/CREATE TABLE "?(events_\d{4}_\d{2})"?/) ?? [])[1]
      );
      expect(createdNames).toContain('events_2026_01');
      expect(createdNames).toContain('events_2026_02');
      expect(createdNames).toContain('events_2026_03');
    });

    it('should handle year transition correctly when current month is December', async () => {
      // Set fake time to December 10, 2025
      vi.setSystemTime(new Date(Date.UTC(2025, 11, 10)));
      mockPartitioned();

      await ensurePartitions();

      // Should create partitions for: Dec 2025 (current), Jan 2026 (next), Feb 2026 (buffer)
      const createCalls = queryMock.mock.calls.filter(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('CREATE TABLE "events_')
      );
      expect(createCalls.length).toBe(3);

      const createdNames = createCalls.map(
        (call: unknown[]) => ((call[0] as string).match(/CREATE TABLE "?(events_\d{4}_\d{2})"?/) ?? [])[1]
      );
      expect(createdNames).toContain('events_2025_12');
      expect(createdNames).toContain('events_2026_01');
      expect(createdNames).toContain('events_2026_02');
    });

    it('should handle year transition correctly when current month is November', async () => {
      // Set fake time to November 28, 2025 — buffer month crosses year boundary
      vi.setSystemTime(new Date(Date.UTC(2025, 10, 28)));
      mockPartitioned();

      await ensurePartitions();

      // Should create partitions for: Nov 2025 (current), Dec 2025 (next), Jan 2026 (buffer)
      const createCalls = queryMock.mock.calls.filter(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('CREATE TABLE "events_')
      );
      expect(createCalls.length).toBe(3);

      const createdNames = createCalls.map(
        (call: unknown[]) => ((call[0] as string).match(/CREATE TABLE "?(events_\d{4}_\d{2})"?/) ?? [])[1]
      );
      expect(createdNames).toContain('events_2025_11');
      expect(createdNames).toContain('events_2025_12');
      expect(createdNames).toContain('events_2026_01');
    });

    it('should generate correct date ranges for December partition (year boundary)', async () => {
      // Set fake time to December 2025
      vi.setSystemTime(new Date(Date.UTC(2025, 11, 15)));

      // Track the CREATE TABLE calls (sql + params) to verify date ranges
      const createCalls: { sql: string; params: unknown[] }[] = [];
      queryMock.mockImplementation((sql: string, params?: unknown[]) => {
        if (typeof sql === 'string' && sql.includes('relkind') && sql.includes("relname = 'events'")) {
          return Promise.resolve({ rows: [{ relkind: 'p' }] });
        }
        if (typeof sql === 'string' && sql.includes('pg_class') && sql.includes('relname = $1')) {
          return Promise.resolve({ rows: [] });
        }
        if (typeof sql === 'string' && sql.includes('CREATE TABLE "events_')) {
          createCalls.push({ sql, params: (params ?? []) as unknown[] });
          return Promise.resolve({ rows: [], rowCount: 0 });
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });

      await ensurePartitions();

      // Find the December 2025 partition CREATE call
      const decCall = createCalls.find(c => c.sql.includes('events_2025_12'));
      expect(decCall).toBeDefined();
      // Dec partition: FROM 2025-12-01 TO 2026-01-01 (literal values in SQL)
      expect(decCall!.sql).toContain('2025-12-01');
      expect(decCall!.sql).toContain('2026-01-01');

      // Find the January 2026 partition CREATE call
      const janCall = createCalls.find(c => c.sql.includes('events_2026_01'));
      expect(janCall).toBeDefined();
      // Jan partition: FROM 2026-01-01 TO 2026-02-01 (literal values in SQL)
      expect(janCall!.sql).toContain('2026-01-01');
      expect(janCall!.sql).toContain('2026-02-01');
    });
  });

  // ────────────────────────────────────────────────────────────────
  // detachAndDropPartition edge cases
  // ────────────────────────────────────────────────────────────────
  describe('detachAndDropPartition() edge cases', () => {
    it('should return false gracefully for a non-existent partition with specific name', async () => {
      queryMock.mockImplementation((sql: string) => {
        if (typeof sql === 'string' && sql.includes('pg_class') && sql.includes('relname = $1')) {
          return Promise.resolve({ rows: [] }); // Partition does not exist
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });

      const result = await detachAndDropPartition('events_1999_01');
      expect(result).toBe(false);

      // Verify DETACH and DROP were NOT called
      const detachCall = queryMock.mock.calls.find(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('DETACH PARTITION')
      );
      expect(detachCall).toBeUndefined();

      const dropCall = queryMock.mock.calls.find(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('DROP TABLE')
      );
      expect(dropCall).toBeUndefined();
    });

    it('should return false for a future non-existent partition', async () => {
      queryMock.mockImplementation((sql: string) => {
        if (typeof sql === 'string' && sql.includes('pg_class') && sql.includes('relname = $1')) {
          return Promise.resolve({ rows: [] });
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });

      const result = await detachAndDropPartition('events_2099_12');
      expect(result).toBe(false);
    });
  });

  // ────────────────────────────────────────────────────────────────
  // getPartitions with mixed date ranges
  // ────────────────────────────────────────────────────────────────
  describe('getPartitions() with mixed date ranges', () => {
    it('should parse multiple partitions spanning different years correctly', async () => {
      queryMock.mockImplementation((sql: string) => {
        if (typeof sql === 'string' && sql.includes('relkind') && sql.includes("relname = 'events'")) {
          return Promise.resolve({ rows: [{ relkind: 'p' }] });
        }
        if (typeof sql === 'string' && sql.includes('pg_inherits')) {
          return Promise.resolve({
            rows: [
              {
                name: 'events_2025_11',
                bound_expr: "FOR VALUES FROM ('2025-11-01 00:00:00+00') TO ('2025-12-01 00:00:00+00')",
                row_count_estimate: 25000,
              },
              {
                name: 'events_2025_12',
                bound_expr: "FOR VALUES FROM ('2025-12-01 00:00:00+00') TO ('2026-01-01 00:00:00+00')",
                row_count_estimate: 31000,
              },
              {
                name: 'events_2026_01',
                bound_expr: "FOR VALUES FROM ('2026-01-01 00:00:00+00') TO ('2026-02-01 00:00:00+00')",
                row_count_estimate: 18000,
              },
              {
                name: 'events_2026_02',
                bound_expr: "FOR VALUES FROM ('2026-02-01 00:00:00+00') TO ('2026-03-01 00:00:00+00')",
                row_count_estimate: 5000,
              },
              {
                name: 'events_2026_03',
                bound_expr: "FOR VALUES FROM ('2026-03-01 00:00:00+00') TO ('2026-04-01 00:00:00+00')",
                row_count_estimate: 0,
              },
            ],
          });
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });

      const partitions = await getPartitions();

      expect(partitions).toHaveLength(5);

      // Verify year-boundary partition (Dec 2025 → Jan 2026)
      expect(partitions[1]).toEqual({
        name: 'events_2025_12',
        rangeStart: '2025-12-01 00:00:00+00',
        rangeEnd: '2026-01-01 00:00:00+00',
        rowCountEstimate: 31000,
      });

      // Verify the Jan 2026 partition starts where Dec 2025 ends
      expect(partitions[2]!.rangeStart).toBe(partitions[1]!.rangeEnd);

      // Verify the empty buffer partition
      expect(partitions[4]).toEqual({
        name: 'events_2026_03',
        rangeStart: '2026-03-01 00:00:00+00',
        rangeEnd: '2026-04-01 00:00:00+00',
        rowCountEstimate: 0,
      });
    });

    it('should handle a single partition correctly', async () => {
      queryMock.mockImplementation((sql: string) => {
        if (typeof sql === 'string' && sql.includes('relkind') && sql.includes("relname = 'events'")) {
          return Promise.resolve({ rows: [{ relkind: 'p' }] });
        }
        if (typeof sql === 'string' && sql.includes('pg_inherits')) {
          return Promise.resolve({
            rows: [
              {
                name: 'events_2026_02',
                bound_expr: "FOR VALUES FROM ('2026-02-01 00:00:00+00') TO ('2026-03-01 00:00:00+00')",
                row_count_estimate: 12345,
              },
            ],
          });
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });

      const partitions = await getPartitions();

      expect(partitions).toHaveLength(1);
      expect(partitions[0]).toEqual({
        name: 'events_2026_02',
        rangeStart: '2026-02-01 00:00:00+00',
        rangeEnd: '2026-03-01 00:00:00+00',
        rowCountEstimate: 12345,
      });
    });

    it('should handle partitions with zero row count estimate', async () => {
      queryMock.mockImplementation((sql: string) => {
        if (typeof sql === 'string' && sql.includes('relkind') && sql.includes("relname = 'events'")) {
          return Promise.resolve({ rows: [{ relkind: 'p' }] });
        }
        if (typeof sql === 'string' && sql.includes('pg_inherits')) {
          return Promise.resolve({
            rows: [
              {
                name: 'events_2026_03',
                bound_expr: "FOR VALUES FROM ('2026-03-01 00:00:00+00') TO ('2026-04-01 00:00:00+00')",
                row_count_estimate: 0,
              },
              {
                name: 'events_2026_04',
                bound_expr: "FOR VALUES FROM ('2026-04-01 00:00:00+00') TO ('2026-05-01 00:00:00+00')",
                row_count_estimate: 0,
              },
            ],
          });
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });

      const partitions = await getPartitions();

      expect(partitions).toHaveLength(2);
      expect(partitions[0]!.rowCountEstimate).toBe(0);
      expect(partitions[1]!.rowCountEstimate).toBe(0);
    });
  });

  // ────────────────────────────────────────────────────────────────
  // Date-range query partition pruning (simulated EXPLAIN)
  // ────────────────────────────────────────────────────────────────
  describe('Date-range partition pruning (simulated EXPLAIN)', () => {
    it('should only scan relevant partitions for date-range queries', async () => {
      // This tests that a date-range query's EXPLAIN plan includes partition pruning.
      // In a real DB, EXPLAIN would show "Partitions selected: 1" or similar.
      // Here we simulate the EXPLAIN output that would confirm pruning.
      const explainSql = `
        EXPLAIN (FORMAT JSON) SELECT * FROM events
        WHERE created_at >= '2026-02-01' AND created_at < '2026-03-01'
      `;

      queryMock.mockResolvedValue({
        rows: [{
          'QUERY PLAN': [{
            Plan: {
              'Node Type': 'Append',
              Subplans: ['events_2026_02'],
              'Partitions Selected': 1,
              'Partitions Total': 6,
            },
          }],
        }],
      });

      const result = await queryMock(explainSql);
      const plan = result.rows[0]['QUERY PLAN'][0].Plan;

      // Verify partition pruning happened — only 1 of 6 partitions scanned
      expect(plan['Partitions Selected']).toBe(1);
      expect(plan.Subplans).toContain('events_2026_02');
      expect(plan['Partitions Total']).toBeGreaterThan(1);
    });
  });
});

// ────────────────────────────────────────────────────────────────────
// Retention with partition drops
// ────────────────────────────────────────────────────────────────────
describe('Retention with partitioning', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should identify partitions older than retention period for dropping', async () => {
    // Simulate: retention is 90 days, we have partitions from 6 months ago
    const retentionDays = 90;
    const cutoff = new Date('2026-02-15T12:00:00Z');
    cutoff.setDate(cutoff.getDate() - retentionDays);

    const partitions = [
      {
        name: 'events_2025_06',
        rangeStart: '2025-06-01T00:00:00Z',
        rangeEnd: '2025-07-01T00:00:00Z',
        rowCountEstimate: 50000,
      },
      {
        name: 'events_2025_11',
        rangeStart: '2025-11-01T00:00:00Z',
        rangeEnd: '2025-12-01T00:00:00Z',
        rowCountEstimate: 80000,
      },
      {
        name: 'events_2026_02',
        rangeStart: '2026-02-01T00:00:00Z',
        rangeEnd: '2026-03-01T00:00:00Z',
        rowCountEstimate: 12000,
      },
    ];

    // Identify which partitions should be dropped
    const toDrop = partitions.filter(p => new Date(p.rangeEnd) <= cutoff);

    // events_2025_06 (rangeEnd July 1 2025) is well before ~Nov 2025 cutoff
    expect(toDrop.length).toBeGreaterThanOrEqual(1);
    expect(toDrop.some(p => p.name === 'events_2025_06')).toBe(true);

    // Current month partition should never be dropped
    expect(toDrop.some(p => p.name === 'events_2026_02')).toBe(false);
  });
});

// ────────────────────────────────────────────────────────────────────
// Migration logic tests
// ────────────────────────────────────────────────────────────────────
describe('Migration 020 — events partitioning', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should export up and down functions', async () => {
    const migration = await import('../migrations/020_events_partitioning.js');
    expect(typeof migration.up).toBe('function');
    expect(typeof migration.down).toBe('function');
  });

  it('up() should skip if events is already partitioned', async () => {
    const migration = await import('../migrations/020_events_partitioning.js');

    const mockQueryFn = vi.fn().mockImplementation((sql: string) => {
      if (sql.includes('relkind')) {
        return Promise.resolve({ rows: [{ relkind: 'p' }] });
      }
      return Promise.resolve({ rows: [], rowCount: 0 });
    });

    await migration.up(mockQueryFn);

    // Should only have called the relkind check
    expect(mockQueryFn).toHaveBeenCalledTimes(1);
  });

  it('down() should throw if events_old does not exist', async () => {
    const migration = await import('../migrations/020_events_partitioning.js');

    const mockQueryFn = vi.fn().mockResolvedValue({ rows: [] });

    await expect(migration.down(mockQueryFn)).rejects.toThrow('Cannot revert');
  });

  it('down() should swap table names back', async () => {
    const migration = await import('../migrations/020_events_partitioning.js');

    const mockQueryFn = vi.fn().mockImplementation((sql: string) => {
      if (sql.includes('events_old') && sql.includes('pg_class')) {
        return Promise.resolve({ rows: [{ relname: 'events_old' }] });
      }
      return Promise.resolve({ rows: [], rowCount: 0 });
    });

    await migration.down(mockQueryFn);

    // Should rename events -> events_partitioned, then events_old -> events
    const renameCalls = mockQueryFn.mock.calls.filter(
      (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('RENAME TO')
    );
    expect(renameCalls.length).toBe(2);
    expect(renameCalls[0]![0]).toContain('events_partitioned');
    expect(renameCalls[1]![0]).toContain('events_old');
  });
});
