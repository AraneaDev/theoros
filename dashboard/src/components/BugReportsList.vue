<script lang="ts" setup>
/* global Blob */
import { ref } from 'vue';
import { useAsyncData } from '../composables/useAsyncData';
import { marked } from 'marked';
import { fetchBugReports, updateBugReport, deleteBugReport, fetchErrorSessions, type BugReport, type Project, type ErrorSession } from '../api';
import { useToast } from '../composables/useToast';
import ActionButton from './ui/ActionButton.vue';
import ConfirmDialog from './ConfirmDialog.vue';
import EmptyState from './ui/EmptyState.vue';
import FormField from './ui/FormField.vue';
import Badge from './ui/Badge.vue';
import BaseCard from './ui/BaseCard.vue';
import IconButton from './ui/IconButton.vue';
import SkeletonLoader from './SkeletonLoader.vue';
import SessionTimeline from './SessionTimeline.vue';

const props = defineProps<{
  project: Project;
}>();

const toast = useToast();
const reports = ref<BugReport[]>([]);
const expandedId = ref<string | null>(null);
const deletingId = ref<string | null>(null);
const updatingId = ref<string | null>(null);
const showDeleteConfirm = ref(false);
const pendingDeleteId = ref<string | null>(null);

// Session data for expanded report
const sessions = ref<ErrorSession[]>([]);
const sessionsLoading = ref(false);
const expandedSessionId = ref<string | null>(null);

const STATUS_OPTIONS = [
  { value: 'open', label: 'Open', color: 'bg-info-text/20 text-info-text' },
  { value: 'in_progress', label: 'In Progress', color: 'bg-warning-text/20 text-warning-text' },
  { value: 'resolved', label: 'Resolved', color: 'bg-success-text/20 text-success-text' },
  { value: 'wont_fix', label: "Won't Fix", color: 'bg-text-faint/20 text-text-faint' },
] as const;

function statusBadgeVariant(status: string): 'info' | 'warning' | 'success' | 'neutral' {
  if (status === 'open') return 'info';
  if (status === 'in_progress') return 'warning';
  if (status === 'resolved') return 'success';
  return 'neutral';
}

function statusLabel(status: string): string {
  return STATUS_OPTIONS.find(s => s.value === status)?.label || status;
}

function renderMarkdown(md: string): string {
  return marked.parse(md, { async: false }) as string;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { loading, error, refresh: _loadReports } = useAsyncData(
  async () => {
    reports.value = await fetchBugReports(props.project.id);
  },
  [() => props.project.id],
);

async function handleStatusChange(report: BugReport, newStatus: string) {
  updatingId.value = report.id;
  try {
    const updated = await updateBugReport(props.project.id, report.id, { status: newStatus });
    const idx = reports.value.findIndex(r => r.id === report.id);
    if (idx !== -1) reports.value[idx] = updated;
  } catch (error_) {
    toast.error(error_ instanceof Error ? error_.message : 'Failed to update status');
  } finally {
    updatingId.value = null;
  }
}

function handleDelete(id: string) {
  pendingDeleteId.value = id;
  showDeleteConfirm.value = true;
}

async function confirmDelete() {
  const id = pendingDeleteId.value;
  if (!id) return;
  showDeleteConfirm.value = false;
  deletingId.value = id;
  try {
    await deleteBugReport(props.project.id, id);
    reports.value = reports.value.filter(r => r.id !== id);
  } catch (error_) {
    toast.error(error_ instanceof Error ? error_.message : 'Failed to delete report');
  } finally {
    deletingId.value = null;
    pendingDeleteId.value = null;
  }
}

async function toggleExpand(id: string) {
  if (expandedId.value === id) {
    expandedId.value = null;
    return;
  }
  expandedId.value = id;
  expandedSessionId.value = null;

  // Load sessions for this error
  const report = reports.value.find(r => r.id === id);
  if (report?.error_message) {
    sessionsLoading.value = true;
    try {
      sessions.value = await fetchErrorSessions(props.project.id, report.error_message, report.error_filename || undefined);
      // Auto-expand first session
      if (sessions.value.length > 0) {
        expandedSessionId.value = sessions.value[0]!.session_id;
      }
    } catch {
      sessions.value = [];
    } finally {
      sessionsLoading.value = false;
    }
  } else {
    sessions.value = [];
  }
}

function toggleSessionEvents(sessionId: string) {
  if (expandedSessionId.value === sessionId) {
    expandedSessionId.value = null;
    return;
  }
  expandedSessionId.value = sessionId;
}

function downloadReport(report: BugReport) {
  const slug = report.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  const filename = `bug-report-${slug}.md`;
  const blob = new Blob([report.markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || seconds === 0) return '--';
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

// Extract metadata from markdown for the info panel
function extractMetadata(report: BugReport): Array<{ label: string; value: string }> {
  const items: Array<{ label: string; value: string }> = [];
  const lines = report.markdown.split('\n');
  for (const line of lines) {
    const match = line.match(/^\| \*\*(.+?)\*\* \| (.+?) \|$/);
    if (match && match[1] && match[2]) {
      items.push({ label: match[1], value: match[2].replace(/`/g, '') });
    }
  }
  return items;
}

function totalErrors(): number {
  return sessions.value.reduce((sum, s) => sum + Number(s.error_count), 0);
}

function errorRate(): string {
  const total = totalErrors();
  const count = sessions.value.length;
  if (!count) return '0';
  return (total / count).toFixed(1);
}

</script>

<template>
  <BaseCard title="Saved Bug Reports" description="Bug reports saved from error details">
    <div>
      <!-- Loading -->
      <div v-if="loading" class="space-y-2">
        <SkeletonLoader type="list-row" :count="3" />
      </div>

      <!-- Error -->
      <div v-else-if="error" class="text-xs text-error-text py-4 text-center">{{ error }}</div>

      <!-- Empty -->
      <EmptyState v-else-if="reports.length === 0" title="No bug reports saved yet" message="Bug reports saved from error details will appear here." icon="inbox" />

      <!-- List -->
      <div v-else class="space-y-2">
        <div v-for="report in reports" :key="report.id" class="rounded-lg bg-surface-raised border border-border-default overflow-hidden">
          <!-- Header row -->
          <div class="flex items-center gap-2 p-2.5 cursor-pointer hover:bg-surface-hover transition-colors" @click="toggleExpand(report.id)">
            <svg class="w-3.5 h-3.5 text-text-faint transition-transform duration-150 flex-shrink-0" :class="{ 'rotate-90': expandedId === report.id }" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M9 5l7 7-7 7" /></svg>
            <span class="text-xs font-medium text-text-primary truncate flex-1">{{ report.title }}</span>
            <Badge :variant="statusBadgeVariant(report.status)" size="xs" class="flex-shrink-0">{{ statusLabel(report.status) }}</Badge>
            <span class="text-2xs text-text-faint flex-shrink-0">{{ new Date(report.created_at).toLocaleDateString() }}</span>
          </div>

          <!-- Expanded content -->
          <div v-if="expandedId === report.id" class="border-t border-border-default">
            <!-- Toolbar -->
            <div class="flex items-center gap-2 px-3 py-2 border-b border-border-default/50 bg-surface-alt/30">
              <label class="text-2xs text-text-secondary">Status:</label>
              <FormField type="select" :model-value="report.status" @update:model-value="handleStatusChange(report, $event)" :disabled="updatingId === report.id">
                <option v-for="opt in STATUS_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
              </FormField>

              <div class="ml-auto flex items-center gap-1">
                <ActionButton variant="secondary" size="xs" title="Download as Markdown" @click.stop="downloadReport(report)">
                  <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg></template>
                  .md
                </ActionButton>
                <IconButton
                  label="Delete report"
                  variant="danger"
                  tooltip="Delete report"
                  :disabled="deletingId === report.id"
                  @click.stop="handleDelete(report.id)"
                >
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                </IconButton>
              </div>
            </div>

            <!-- 3-column layout: col 3 sets height, col 1+2 scroll to match -->
            <div class="bug-report-grid grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-border-default">
              <!-- Column 1: Rendered Markdown -->
              <div class="p-3 sm:p-4 overflow-auto custom-scrollbar">
                <!-- eslint-disable-next-line vue/no-v-html -->
                <div class="bug-report-md text-sm text-text-primary" v-html="renderMarkdown(report.markdown)"></div>
              </div>

              <!-- Column 2: Affected Sessions & Events -->
              <div class="p-3 sm:p-4 overflow-auto custom-scrollbar">
                <div v-if="sessionsLoading" class="text-xs text-text-faint py-4 text-center">Loading sessions...</div>
                <div v-else-if="sessions.length === 0" class="text-xs text-text-faint py-4 text-center">No sessions found for this error.</div>
                <div v-else class="space-y-1.5">
                  <div v-for="sess in sessions" :key="sess.session_id">
                    <button
                      @click="toggleSessionEvents(sess.session_id)"
                      class="w-full text-left px-3 py-2 rounded-lg transition-colors group"
                      :class="expandedSessionId === sess.session_id ? 'bg-surface-alt' : 'bg-surface-alt hover:bg-surface-hover'"
                    >
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-xs font-mono text-primary-text group-hover:underline truncate">{{ sess.session_id.slice(0, 12) }}...</span>
                        <span class="text-2xs text-text-faint whitespace-nowrap">{{ sess.error_count }} error{{ Number(sess.error_count) !== 1 ? 's' : '' }}</span>
                      </div>
                      <div class="flex items-center gap-3 mt-1 text-2xs text-text-muted">
                        <span v-if="sess.entry_page" class="truncate max-w-[150px]" :title="sess.entry_page">{{ sess.entry_page }}</span>
                        <span v-if="sess.duration_seconds != null">{{ formatDuration(sess.duration_seconds) }}</span>
                      </div>
                    </button>

                    <!-- Session events timeline -->
                    <div v-if="expandedSessionId === sess.session_id" class="bg-surface-alt rounded-lg p-3 mt-1 mb-2">
                      <SessionTimeline :project-id="project.id" :session-id="sess.session_id" compact />
                    </div>
                  </div>
                </div>
              </div>

              <!-- Column 3: Metadata & Info (determines row height) -->
              <div class="p-3 sm:p-4 space-y-3">
                <!-- Impact summary cards -->
                <div class="bg-surface-alt rounded-lg p-3">
                  <div class="text-label mb-2">Impact</div>
                  <div class="grid grid-cols-3 gap-2">
                    <div class="text-center">
                      <div class="text-lg font-extrabold text-badge-purple-text">{{ sessions.length }}</div>
                      <div class="text-2xs text-text-muted">Sessions</div>
                    </div>
                    <div class="text-center">
                      <div class="text-lg font-extrabold text-error-text">{{ totalErrors() }}</div>
                      <div class="text-2xs text-text-muted">Total Errors</div>
                    </div>
                    <div class="text-center">
                      <div class="text-lg font-extrabold text-warning-text">{{ errorRate() }}</div>
                      <div class="text-2xs text-text-muted">Err/Session</div>
                    </div>
                  </div>
                </div>

                <!-- Error metadata -->
                <div class="bg-surface-alt rounded-lg p-3">
                  <div class="text-label mb-2">Error Info</div>
                  <div class="space-y-1.5">
                    <div v-for="item in extractMetadata(report)" :key="item.label" class="flex items-start justify-between gap-2">
                      <span class="text-xs text-text-muted whitespace-nowrap">{{ item.label }}</span>
                      <span
                        class="text-xs text-right truncate"
                        :class="[
                          item.label === 'Source' ? (item.value === 'Server' ? 'font-bold text-badge-purple-text' : 'font-bold text-badge-blue-text') :
                          item.label === 'Error Class' || item.label === 'Location' || item.label === 'Endpoint' || item.label === 'Request ID' ? 'font-mono text-text-secondary' :
                          item.label === 'Severity' ? 'font-bold text-warning-text' :
                          'font-bold text-text-secondary'
                        ]"
                        :title="item.value"
                      >{{ item.value }}</span>
                    </div>
                  </div>
                </div>

                <!-- Fingerprint -->
                <div v-if="report.error_fingerprint" class="bg-surface-alt rounded-lg p-3">
                  <div class="text-label mb-1">Fingerprint</div>
                  <code class="text-xs bg-surface-card border border-border-default rounded px-2 py-1 text-text-secondary break-all font-mono block">{{ report.error_fingerprint }}</code>
                </div>

                <!-- Report timestamps -->
                <div class="bg-surface-alt rounded-lg p-3">
                  <div class="text-label mb-2">Report</div>
                  <div class="space-y-1.5">
                    <div class="flex items-center justify-between">
                      <span class="text-xs text-text-muted">Created</span>
                      <span class="text-xs text-text-secondary tabular-nums">{{ new Date(report.created_at).toLocaleString() }}</span>
                    </div>
                    <div class="flex items-center justify-between">
                      <span class="text-xs text-text-muted">Updated</span>
                      <span class="text-xs text-text-secondary tabular-nums">{{ new Date(report.updated_at).toLocaleString() }}</span>
                    </div>
                    <div class="flex items-center justify-between">
                      <span class="text-xs text-text-muted">Status</span>
                      <Badge :variant="statusBadgeVariant(report.status)" size="xs">{{ statusLabel(report.status) }}</Badge>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </BaseCard>

  <ConfirmDialog
    :show="showDeleteConfirm"
    title="Delete Bug Report"
    message="Are you sure you want to delete this bug report? This action cannot be undone."
    confirm-label="Delete"
    variant="danger"
    @confirm="confirmDelete"
    @cancel="showDeleteConfirm = false; pendingDeleteId = null"
  />
</template>

<style scoped>
/* 3-col layout: col 3 determines row height, col 1+2 scroll to fit */
@media (min-width: 1024px) {
  .bug-report-grid {
    grid-template-columns: 1fr 1fr 1fr;
  }
  .bug-report-grid > :nth-child(1),
  .bug-report-grid > :nth-child(2) {
    height: 0;
    min-height: 100%;
    overflow-y: auto;
  }
}

/* Markdown rendering styles scoped to bug reports */
.bug-report-md :deep(h1) {
  font-size: 1.25rem;
  font-weight: 700;
  margin-bottom: 0.75rem;
  color: var(--color-text-primary);
}

.bug-report-md :deep(h2) {
  font-size: 1rem;
  font-weight: 600;
  margin-top: 1.25rem;
  margin-bottom: 0.5rem;
  padding-bottom: 0.25rem;
  border-bottom: 1px solid var(--color-border-default);
  color: var(--color-text-primary);
}

.bug-report-md :deep(h3) {
  font-size: 0.875rem;
  font-weight: 600;
  margin-top: 1rem;
  margin-bottom: 0.375rem;
  color: var(--color-text-primary);
}

.bug-report-md :deep(blockquote) {
  margin: 0.5rem 0;
  padding: 0.5rem 0.75rem;
  border-left: 3px solid var(--color-primary);
  background: var(--color-surface-alt);
  border-radius: 0 0.375rem 0.375rem 0;
  color: var(--color-text-secondary);
}

.bug-report-md :deep(blockquote p) {
  margin: 0;
}

.bug-report-md :deep(table) {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.75rem;
  margin: 0.5rem 0;
}

.bug-report-md :deep(thead tr) {
  border-bottom: 2px solid var(--color-border-default);
}

.bug-report-md :deep(th) {
  text-align: left;
  padding: 0.375rem 0.5rem;
  font-weight: 600;
  color: var(--color-text-muted);
  text-transform: uppercase;
  font-size: 0.625rem;
  letter-spacing: 0.05em;
}

.bug-report-md :deep(td) {
  padding: 0.375rem 0.5rem;
  color: var(--color-text-primary);
  border-bottom: 1px solid var(--color-border-default);
  vertical-align: top;
}

.bug-report-md :deep(tbody tr:last-child td) {
  border-bottom: none;
}

.bug-report-md :deep(tbody tr:hover) {
  background: var(--color-surface-hover);
}

.bug-report-md :deep(code) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.7rem;
  padding: 0.125rem 0.375rem;
  background: var(--color-surface-alt);
  border: 1px solid var(--color-border-default);
  border-radius: 0.25rem;
  color: var(--color-text-secondary);
}

.bug-report-md :deep(pre) {
  margin: 0.5rem 0;
  padding: 0.75rem;
  background: var(--color-surface-alt);
  border: 1px solid var(--color-border-default);
  border-radius: 0.5rem;
  overflow-x: auto;
  font-size: 0.7rem;
  line-height: 1.5;
}

.bug-report-md :deep(pre code) {
  padding: 0;
  background: none;
  border: none;
  color: var(--color-text-secondary);
}

.bug-report-md :deep(ul),
.bug-report-md :deep(ol) {
  margin: 0.375rem 0;
  padding-left: 1.25rem;
}

.bug-report-md :deep(li) {
  margin: 0.125rem 0;
  color: var(--color-text-primary);
}

.bug-report-md :deep(strong) {
  font-weight: 600;
  color: var(--color-text-primary);
}

.bug-report-md :deep(em) {
  color: var(--color-text-faint);
}

.bug-report-md :deep(hr) {
  margin: 1rem 0;
  border: none;
  border-top: 1px solid var(--color-border-default);
}

.bug-report-md :deep(p) {
  margin: 0.375rem 0;
}
</style>
