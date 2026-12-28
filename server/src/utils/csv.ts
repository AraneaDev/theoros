import type { FastifyReply } from 'fastify';

/**
 * Escape a value for CSV output.
 * Wraps in quotes if the value contains commas, quotes, or newlines.
 */
function escapeCsvValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return '"' + str.replaceAll('"', '""') + '"';
  }
  return str;
}

/**
 * Convert an array of objects to a CSV string.
 * @param rows - Array of row objects
 * @param columns - Column definitions: { key, label } pairs
 */
export function rowsToCsv(
  rows: Record<string, unknown>[],
  columns: Array<{ key: string; label: string }>
): string {
  const header = columns.map(c => escapeCsvValue(c.label)).join(',');
  const body = rows.map(row =>
    columns.map(c => escapeCsvValue(row[c.key])).join(',')
  ).join('\n');
  return header + '\n' + body;
}

/**
 * Send a CSV response with proper headers for file download.
 */
export function sendCsv(reply: FastifyReply, csv: string, filename: string): void {
  reply
    .header('Content-Type', 'text/csv; charset=utf-8')
    .header('Content-Disposition', `attachment; filename="${filename}"`)
    .send(csv);
}
