import type { ErrorListItem } from '../api';

export interface BugReportContext {
  error: ErrorListItem;
  projectName: string;
  summary?: { count: number; sessions: number; firstSeen: Date | null; lastSeen: Date | null };
  sessions?: Array<{ session_id: string; error_count: number; entry_page?: string | null; duration_seconds?: number | null }>;
  relatedErrors?: Array<{ message: string; filename: string; count: number | string; source: string }>;
  trendData?: Array<{ date: string; count: string }>;
  fingerprint?: string;
}

/** Generates a concise title for a bug report from an error item. */
export function generateBugReportTitle(error: ErrorListItem): string {
  const prefix = error.source === 'server' ? '[Server] ' : '[Client] ';
  const cls = error.error_class ? `${error.error_class}: ` : '';
  const msg = error.message || 'Unknown error';
  const full = `${prefix}${cls}${msg}`;
  return full.length > 200 ? full.slice(0, 197) + '...' : full;
}

function formatDate(date: Date | string | null): string {
  if (!date) return 'N/A';
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
}

function errorRate(summary: { count: number; sessions: number }): string {
  if (!summary.sessions) return '';
  const rate = ((summary.count / summary.sessions) * 100).toFixed(1);
  return `${rate}%`;
}

function buildMetadataRows(error: ErrorListItem, projectName: string, sourceTag: string, fingerprint?: string): string[] {
  const rows: string[] = [
    '| Field | Value |',
    '|-------|-------|',
    `| **Project** | ${projectName} |`,
    `| **Source** | ${sourceTag} |`,
  ];
  if (error.error_class) rows.push(`| **Error Class** | \`${error.error_class}\` |`);
  if (error.severity) rows.push(`| **Severity** | ${error.severity} |`);
  if (error.http_status) rows.push(`| **HTTP Status** | ${error.http_status} |`);
  if (error.filename) {
    const loc = `\`${error.filename}${error.line ? `:${error.line}` : ''}${error.column ? `:${error.column}` : ''}\``;
    rows.push(`| **Location** | ${loc} |`);
  }
  if (error.url) rows.push(`| **URL** | ${error.url} |`);
  if (error.endpoint && error.endpoint !== error.url) rows.push(`| **Endpoint** | \`${error.endpoint}\` |`);
  if (error.runtime) rows.push(`| **Runtime** | ${error.runtime} |`);
  if (fingerprint) rows.push(`| **Fingerprint** | \`${fingerprint}\` |`);
  if (error.request_id) rows.push(`| **Request ID** | \`${error.request_id}\` |`);
  rows.push('');
  return rows;
}

function buildImpactSection(summary: BugReportContext['summary']): string[] {
  if (!summary) return [];
  const rows: string[] = [
    '## Impact',
    '',
    '| Metric | Value |',
    '|--------|-------|',
    `| Occurrences | **${summary.count.toLocaleString()}** |`,
    `| Affected Sessions | **${summary.sessions.toLocaleString()}** |`,
  ];
  const rate = errorRate(summary);
  if (rate) rows.push(`| Error Rate | ${rate} (errors per session) |`);
  rows.push(
    `| First Seen | ${formatDate(summary.firstSeen)} |`,
    `| Last Seen | ${formatDate(summary.lastSeen)} |`,
    '',
  );
  return rows;
}

function buildTrendSection(trendData: BugReportContext['trendData']): string[] {
  if (!trendData || trendData.length === 0) return [];
  const maxCount = Math.max(...trendData.map(d => Number(d.count)));
  const barWidth = 20;
  const rows: string[] = ['## Occurrence Trend', '', '```'];
  for (const point of trendData) {
    const n = Number(point.count);
    const bar = maxCount > 0 ? '█'.repeat(Math.round((n / maxCount) * barWidth)) : '';
    rows.push(`${point.date}  ${bar.padEnd(barWidth)} ${String(n).padStart(5)}`);
  }
  rows.push('```', '');
  return rows;
}

function buildSessionsSection(sessions: BugReportContext['sessions']): string[] {
  if (!sessions || sessions.length === 0) return [];
  const capped = sessions.slice(0, 10);
  const rows: string[] = [
    `## Affected Sessions (${sessions.length})`,
    '',
    '| Session | Entry Page | Duration | Errors |',
    '|---------|-----------|----------|--------|',
  ];
  for (const s of capped) {
    const sid = `\`${s.session_id.length > 12 ? s.session_id.slice(0, 12) + '...' : s.session_id}\``;
    const duration = s.duration_seconds != null ? `${s.duration_seconds}s` : '--';
    rows.push(`| ${sid} | ${s.entry_page || '--'} | ${duration} | ${s.error_count} |`);
  }
  if (sessions.length > 10) {
    rows.push('', `_...and ${sessions.length - 10} more sessions_`);
  }
  rows.push('');
  return rows;
}

function buildRelatedErrorsSection(relatedErrors: BugReportContext['relatedErrors']): string[] {
  if (!relatedErrors || relatedErrors.length === 0) return [];
  const rows: string[] = [
    '## Related Errors',
    '',
    '| Error | File | Count | Source |',
    '|-------|------|-------|--------|',
  ];
  for (const re of relatedErrors) {
    rows.push(`| ${re.message} | \`${re.filename}\` | ${re.count} | ${re.source} |`);
  }
  rows.push('');
  return rows;
}

/** Generates full bug report markdown content from the given context. */
export function generateBugReportMarkdown(ctx: BugReportContext): string {
  const { error, projectName, summary, sessions, relatedErrors, trendData, fingerprint } = ctx;

  const sourceTag = error.source === 'server' ? 'Server' : 'Client';
  const lines: string[] = [
    '# Bug Report',
    '',
    `> **${error.message || 'Unknown error'}**`,
    '',
    ...buildMetadataRows(error, projectName, sourceTag, fingerprint),
    ...buildImpactSection(summary),
    ...buildTrendSection(trendData),
    ...buildSessionsSection(sessions),
    ...buildRelatedErrorsSection(relatedErrors),
  ];

  // Stack Trace
  if (error.stack) {
    lines.push('## Stack Trace', '', '```', error.stack, '```', '');
  }

  // Footer
  const today = new Date().toISOString().split('T')[0];
  lines.push('---', '', `*Generated by usage-tracker on ${today}*`);

  return lines.join('\n');
}
