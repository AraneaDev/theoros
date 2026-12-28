/**
 * Write-Ahead Log (WAL) for the event ingestion buffer.
 *
 * Persists event batches to disk before they are inserted into Postgres,
 * ensuring crash recovery. Each flush batch is written as a `.jsonl` file
 * (one JSON-serialized BufferedEvent per line). Files are deleted after
 * successful INSERT; on startup any remaining files are recovered.
 *
 * Tradeoff: a crash between INSERT success and WAL delete may cause rare
 * duplicates on recovery — acceptable for analytics workloads.
 *
 * Config:
 *   WAL_DIR — directory for WAL files (default: ../data/wal relative to cwd)
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { BufferedEvent } from './ingestBuffer.js';
import { createServiceLogger } from '../utils/logger.js';

const log = createServiceLogger('wal');

function getWalDir(): string {
  return process.env.WAL_DIR || path.join(process.cwd(), '..', 'data', 'wal');
}

let counter = 0;

/**
 * Ensure the WAL directory exists.
 */
export function ensureWalDir(): void {
  fs.mkdirSync(getWalDir(), { recursive: true });
}

/**
 * Generate a unique batch ID for a WAL file.
 */
export function generateBatchId(): string {
  return `${Date.now()}-${++counter}`;
}

/**
 * Write a batch of events to a WAL file (async).
 * Uses fdatasync for durability.
 */
export async function writeBatch(batchId: string, events: BufferedEvent[]): Promise<void> {
  const filePath = path.join(getWalDir(), `${batchId}.jsonl`);
  const content = events.map(e => JSON.stringify(e)).join('\n') + '\n';
  const fh = await fsp.open(filePath, 'w');
  try {
    await fh.write(content);
    await fh.datasync();
  } finally {
    await fh.close();
  }
}

/**
 * Remove a WAL file after successful INSERT. Swallows ENOENT.
 */
export function removeBatch(batchId: string): void {
  const filePath = path.join(getWalDir(), `${batchId}.jsonl`);
  try {
    fs.unlinkSync(filePath);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

/**
 * Recover all pending events from WAL files on startup.
 * Reads all `.jsonl` files sorted by name, parses events, deletes files,
 * and returns the recovered events.
 */
export function recoverPendingEvents(): BufferedEvent[] {
  ensureWalDir();

  let files: string[];
  try {
    files = fs.readdirSync(getWalDir())
      .filter(f => f.endsWith('.jsonl'))
      .sort();
  } catch {
    return [];
  }

  if (files.length === 0) return [];

  const recovered: BufferedEvent[] = [];

  for (const file of files) {
    const filePath = path.join(getWalDir(), file);
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split('\n').filter(line => line.trim());
      for (const line of lines) {
        try {
          recovered.push(JSON.parse(line) as BufferedEvent);
        } catch {
          log.warn({ file }, 'Skipping malformed line');
        }
      }
      fs.unlinkSync(filePath);
    } catch (error) {
      log.error({ file, err: error }, 'Error reading WAL file');
    }
  }

  if (recovered.length > 0) {
    log.info({ events: recovered.length, files: files.length }, 'Recovered events from WAL');
  }

  return recovered;
}

/**
 * Get stats about the current WAL directory.
 */
export function getWalStats(): { fileCount: number; totalSizeBytes: number } {
  try {
    const files = fs.readdirSync(getWalDir()).filter(f => f.endsWith('.jsonl'));
    let totalSizeBytes = 0;
    for (const file of files) {
      try {
        const stat = fs.statSync(path.join(getWalDir(), file));
        totalSizeBytes += stat.size;
      } catch {
        // skip unreadable files
      }
    }
    return { fileCount: files.length, totalSizeBytes };
  } catch {
    return { fileCount: 0, totalSizeBytes: 0 };
  }
}
