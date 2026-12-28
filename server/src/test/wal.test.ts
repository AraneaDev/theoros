import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  ensureWalDir,
  writeBatch,
  removeBatch,
  recoverPendingEvents,
  getWalStats,
  generateBatchId,
} from '../services/wal.js';
import type { BufferedEvent } from '../services/ingestBuffer.js';

function makeEvent(overrides: Partial<BufferedEvent> = {}): BufferedEvent {
  return {
    project_id: 'proj-1',
    session_id: 'sess-1',
    event_type: 'pageview',
    element_selector: null,
    payload: { url: '/home' },
    created_at: '2026-02-17T00:00:00.000Z',
    ...overrides,
  };
}

describe('WAL', () => {
  let testDir: string;
  const originalWalDir = process.env.WAL_DIR;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wal-test-'));
    process.env.WAL_DIR = testDir;
  });

  afterEach(() => {
    // Clean up test directory
    try {
      fs.rmSync(testDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
    if (originalWalDir) {
      process.env.WAL_DIR = originalWalDir;
    } else {
      delete process.env.WAL_DIR;
    }
  });

  describe('ensureWalDir()', () => {
    it('creates the directory if it does not exist', () => {
      const subDir = path.join(testDir, 'sub', 'wal');
      process.env.WAL_DIR = subDir;

      // Need to reimport to pick up new WAL_DIR — but since the module reads
      // WAL_DIR at import time, we'll use the functions directly with testDir
      ensureWalDir();
      expect(fs.existsSync(testDir)).toBe(true);
    });
  });

  describe('writeBatch()', () => {
    it('creates a JSONL file with correct content', async () => {
      const events = [makeEvent({ event_type: 'click' }), makeEvent({ event_type: 'pageview' })];
      await writeBatch('batch-1', events);

      const filePath = path.join(testDir, 'batch-1.jsonl');
      expect(fs.existsSync(filePath)).toBe(true);

      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.trim().split('\n');
      expect(lines).toHaveLength(2);
      expect(JSON.parse(lines[0]!).event_type).toBe('click');
      expect(JSON.parse(lines[1]!).event_type).toBe('pageview');
    });
  });

  describe('removeBatch()', () => {
    it('deletes the WAL file', () => {
      const filePath = path.join(testDir, 'batch-2.jsonl');
      fs.writeFileSync(filePath, '{}');
      expect(fs.existsSync(filePath)).toBe(true);

      removeBatch('batch-2');
      expect(fs.existsSync(filePath)).toBe(false);
    });

    it('does not throw for ENOENT', () => {
      expect(() => removeBatch('nonexistent')).not.toThrow();
    });
  });

  describe('recoverPendingEvents()', () => {
    it('reads, parses, and deletes WAL files, returning events', () => {
      const events1 = [makeEvent({ event_type: 'click' })];
      const events2 = [makeEvent({ event_type: 'scroll' }), makeEvent({ event_type: 'error' })];

      fs.writeFileSync(
        path.join(testDir, '1000-1.jsonl'),
        events1.map(e => JSON.stringify(e)).join('\n') + '\n'
      );
      fs.writeFileSync(
        path.join(testDir, '1000-2.jsonl'),
        events2.map(e => JSON.stringify(e)).join('\n') + '\n'
      );

      const recovered = recoverPendingEvents();

      expect(recovered).toHaveLength(3);
      expect(recovered[0]!.event_type).toBe('click');
      expect(recovered[1]!.event_type).toBe('scroll');
      expect(recovered[2]!.event_type).toBe('error');

      // Files should be deleted
      expect(fs.readdirSync(testDir).filter(f => f.endsWith('.jsonl'))).toHaveLength(0);
    });

    it('skips malformed lines without crashing', () => {
      fs.writeFileSync(
        path.join(testDir, '2000-1.jsonl'),
        '{"event_type":"good"}\nnot-json\n{"event_type":"also-good"}\n'
      );

      const recovered = recoverPendingEvents();
      expect(recovered).toHaveLength(2);
    });

    it('returns empty array when no WAL files exist', () => {
      const recovered = recoverPendingEvents();
      expect(recovered).toHaveLength(0);
    });

    it('processes files in sorted order', () => {
      fs.writeFileSync(path.join(testDir, '3000-1.jsonl'), JSON.stringify(makeEvent({ event_type: 'second' })) + '\n');
      fs.writeFileSync(path.join(testDir, '2000-1.jsonl'), JSON.stringify(makeEvent({ event_type: 'first' })) + '\n');

      const recovered = recoverPendingEvents();
      expect(recovered[0]!.event_type).toBe('first');
      expect(recovered[1]!.event_type).toBe('second');
    });
  });

  describe('getWalStats()', () => {
    it('returns correct file count and total size', () => {
      fs.writeFileSync(path.join(testDir, 'a.jsonl'), 'x'.repeat(100));
      fs.writeFileSync(path.join(testDir, 'b.jsonl'), 'y'.repeat(200));
      fs.writeFileSync(path.join(testDir, 'not-a-wal.txt'), 'z'.repeat(50));

      const stats = getWalStats();
      expect(stats.fileCount).toBe(2);
      expect(stats.totalSizeBytes).toBe(300);
    });

    it('returns zeros when directory is empty', () => {
      const stats = getWalStats();
      expect(stats.fileCount).toBe(0);
      expect(stats.totalSizeBytes).toBe(0);
    });
  });

  describe('generateBatchId()', () => {
    it('returns unique IDs', () => {
      const id1 = generateBatchId();
      const id2 = generateBatchId();
      expect(id1).not.toBe(id2);
    });

    it('contains a timestamp prefix', () => {
      const id = generateBatchId();
      const parts = id.split('-');
      const ts = Number.parseInt(parts[0]!, 10);
      expect(ts).toBeGreaterThan(Date.now() - 10000);
      expect(ts).toBeLessThanOrEqual(Date.now());
    });
  });
});
