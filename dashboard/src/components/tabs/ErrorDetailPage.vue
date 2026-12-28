<script lang="ts" setup>
import { ref, computed, watch, onMounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import {
  fetchErrorList,
  fetchErrorSessions,
  fetchErrorTrend,
  fetchErrors,
  saveBugReport,
  type ErrorListItem,
  type ErrorSession,
  type ErrorData,
  type Project,
  type ErrorListFilters,
} from '../../api';
import { generateBugReportMarkdown, generateBugReportTitle } from '../../utils/bugReportTemplate';
import { useDateRange } from '../../composables/useDateRange';
import { useFilters } from '../../composables/useFilters';
import { formatNumber, formatUrl, severityColor } from '../../utils/formatters';
import SessionTimeline from '../SessionTimeline.vue';
import Badge from '../ui/Badge.vue';
import BaseCard from '../ui/BaseCard.vue';
import ActionButton from '../ui/ActionButton.vue';

const props = defineProps<{
  project: Project;
}>();

const router = useRouter();
const route = useRoute();
const { dateRangeParams } = useDateRange();
const { filterParams } = useFilters();

// State
const loading = ref(true);
const error = ref<ErrorListItem | null>(null);
const matchingErrors = ref<ErrorListItem[]>([]);
const affectedSessions = ref<ErrorSession[]>([]);
const sessionsLoading = ref(false);
const trendData = ref<Array<{ date: string; count: string }>>([]);
const trendLoading = ref(false);
const relatedErrors = ref<ErrorData['byMessage']>([]);
const relatedLoading = ref(false);
const showRawStack = ref(false);
const stackCopied = ref(false);

// Route params carry the error identity via query params (optional — page works without them)
const queryMessage = computed(() => route.query.message as string || '');
const queryFilename = computed(() => route.query.filename as string || '');
const querySource = computed(() => route.query.source as string || '');
const queryErrorClass = computed(() => route.query.error_class as string || '');
const routeFingerprint = computed(() => route.params.fingerprint as string || '');

function computeFingerprint(err: ErrorListItem): string {
  const parts = [err.error_class || '', err.filename || '', err.line || '', err.source || ''].join(':');
  let hash = 0;
  for (let i = 0; i < parts.length; i++) {
    hash = ((hash << 5) - hash + parts.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
}

// Stack trace parsing
interface StackFrame {
  functionName: string;
  file: string;
  line: string;
  column: string;
  raw: string;
}

function parseStackTrace(stack: string): StackFrame[] {
  if (!stack) return [];
  const frames: StackFrame[] = [];
  const lines = stack.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();
    // V8 format: "at functionName (file:line:col)"
    const v8Match = trimmed.match(/^at\s+(.+?)\s+\((.+?):(\d+):(\d+)\)$/);
    if (v8Match) {
      frames.push({
        functionName: v8Match[1]!,
        file: v8Match[2]!,
        line: v8Match[3]!,
        column: v8Match[4]!,
        raw: trimmed,
      });
      continue;
    }
    // V8 anonymous: "at file:line:col"
    const v8Anon = trimmed.match(/^at\s+(.+?):(\d+):(\d+)$/);
    if (v8Anon) {
      frames.push({
        functionName: '(anonymous)',
        file: v8Anon[1]!,
        line: v8Anon[2]!,
        column: v8Anon[3]!,
        raw: trimmed,
      });
      continue;
    }
    // Firefox format: "functionName@filename:line:col"
    const ffMatch = trimmed.match(/^(.+?)@(.+?):(\d+):(\d+)$/);
    if (ffMatch) {
      frames.push({
        functionName: ffMatch[1]!,
        file: ffMatch[2]!,
        line: ffMatch[3]!,
        column: ffMatch[4]!,
        raw: trimmed,
      });
      continue;
    }
  }
  return frames;
}

const parsedFrames = computed(() => {
  if (!error.value?.stack) return [];
  return parseStackTrace(error.value.stack);
});

// Sparkline rendering (pure SVG)
const sparklinePath = computed(() => {
  if (trendData.value.length < 2) return '';
  const counts = trendData.value.map(d => Number.parseInt(d.count) || 0);
  const max = Math.max(...counts, 1);
  const width = 300;
  const height = 60;
  const step = width / (counts.length - 1);

  const points = counts.map((c, i) => {
    const x = i * step;
    const y = height - (c / max) * (height - 4) - 2;
    return `${x},${y}`;
  });
  return `M${points.join(' L')}`;
});

const sparklineArea = computed(() => {
  if (trendData.value.length < 2) return '';
  const counts = trendData.value.map(d => Number.parseInt(d.count) || 0);
  const max = Math.max(...counts, 1);
  const width = 300;
  const height = 60;
  const step = width / (counts.length - 1);

  const points = counts.map((c, i) => {
    const x = i * step;
    const y = height - (c / max) * (height - 4) - 2;
    return `${x},${y}`;
  });
  return `M0,${height} L${points.join(' L')} L${width},${height} Z`;
});

const errorSummary = computed(() => {
  if (!error.value) return null;
  // Prefer session-based counts (accurate) over matchingErrors (paginated/limited)
  const hasSessionData = affectedSessions.value.length > 0;
  const count = hasSessionData
    ? affectedSessions.value.reduce((sum, s) => sum + Number(s.error_count), 0)
    : matchingErrors.value.length;
  const sessions = hasSessionData
    ? affectedSessions.value.length
    : new Set(matchingErrors.value.map(e => e.session_id).filter(Boolean)).size;
  const dates = matchingErrors.value.map(e => new Date(e.created_at).getTime()).filter(d => !Number.isNaN(d));
  const firstSeen = dates.length > 0 ? new Date(Math.min(...dates)) : null;
  const lastSeen = dates.length > 0 ? new Date(Math.max(...dates)) : null;
  return { count, sessions, firstSeen, lastSeen };
});

// Navigation
function goBack() {
  router.push({ name: 'errors' });
}

function navigateToSession(sessionId: string) {
  router.push({ name: 'sessions', query: { session_id: sessionId } });
}

function navigateToPage(url: string) {
  router.push({ name: 'pages', query: { url } });
}

function copyToClipboard(text: string): void {
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    navigator.clipboard.writeText(text);
  }
}

const bugReportSaving = ref(false);
const bugReportSaved = ref(false);

async function saveBugReportHandler(err: ErrorListItem) {
  bugReportSaving.value = true;
  try {
    const md = generateBugReportMarkdown({
      error: err,
      projectName: props.project.name,
      summary: errorSummary.value || undefined,
      sessions: affectedSessions.value,
      relatedErrors: relatedErrors.value,
      trendData: trendData.value,
      fingerprint: computeFingerprint(err),
    });
    await saveBugReport(props.project.id, {
      title: generateBugReportTitle(err),
      markdown: md,
      error_fingerprint: computeFingerprint(err),
      error_message: err.message,
      error_filename: err.filename || undefined,
    });
    bugReportSaved.value = true;
    setTimeout(() => { bugReportSaved.value = false; }, 2000);
  } catch {
    // silently fail — user can retry
  } finally {
    bugReportSaving.value = false;
  }
}

function copyStackTrace(err: ErrorListItem) {
  if (err.stack) {
    copyToClipboard(err.stack);
    stackCopied.value = true;
    setTimeout(() => { stackCopied.value = false; }, 2000);
  }
}

// Data loading
async function loadErrorDetail() {
  loading.value = true;
  try {
    const hasQueryParams = queryMessage.value || queryFilename.value || queryErrorClass.value;

    const filters: ErrorListFilters = {
      ...dateRangeParams.value,
      ...filterParams.value,
      limit: hasQueryParams ? 50 : 200,
    };

    // When query params are present, use them for a targeted search
    if (queryMessage.value) filters.search = queryMessage.value;
    if (querySource.value) filters.source = querySource.value;
    if (queryErrorClass.value) filters.errorClass = queryErrorClass.value;

    const result = await fetchErrorList(props.project.id, filters);

    let matches: ErrorListItem[];
    if (hasQueryParams) {
      // Match by message + filename (original approach)
      matches = result.data.filter(e => {
        const msgMatch = !queryMessage.value || e.message === queryMessage.value;
        const fileMatch = !queryFilename.value || e.filename === queryFilename.value;
        return msgMatch && fileMatch;
      });
    } else {
      // No query params — match by fingerprint from URL
      matches = result.data.filter(e => computeFingerprint(e) === routeFingerprint.value);
    }

    matchingErrors.value = matches.length > 0 ? matches : (hasQueryParams ? result.data.slice(0, 1) : []);
    error.value = matchingErrors.value[0] || null;
  } catch (error_) {
    console.error('Failed to load error detail:', error_);
  } finally {
    loading.value = false;
  }
}

async function loadSessions() {
  if (!error.value) return;
  sessionsLoading.value = true;
  try {
    affectedSessions.value = await fetchErrorSessions(
      props.project.id,
      error.value.message,
      error.value.filename || undefined,
      dateRangeParams.value
    );
  } catch {
    affectedSessions.value = [];
  } finally {
    sessionsLoading.value = false;
  }
}

async function loadTrend() {
  if (!error.value) return;
  trendLoading.value = true;
  try {
    // Use the fingerprint route param as the identifier; the server endpoint
    // will also accept message-based lookup via the fingerprint param
    trendData.value = await fetchErrorTrend(
      props.project.id,
      routeFingerprint.value,
      { ...dateRangeParams.value, message: error.value.message, filename: error.value.filename || '' }
    );
  } catch {
    trendData.value = [];
  } finally {
    trendLoading.value = false;
  }
}

async function loadRelatedErrors() {
  if (!error.value) return;
  relatedLoading.value = true;
  try {
    const data = await fetchErrors(props.project.id, dateRangeParams.value, filterParams.value);
    // Filter related: same filename or same source, but different message
    const currentMsg = error.value!.message;
    const currentFile = error.value!.filename;
    const currentSource = error.value!.source;
    relatedErrors.value = (data.byMessage || []).filter(e => {
      if (e.message === currentMsg) return false;
      if (currentFile && e.filename === currentFile) return true;
      if (e.source === currentSource) return true;
      return false;
    }).slice(0, 10);
  } catch {
    relatedErrors.value = [];
  } finally {
    relatedLoading.value = false;
  }
}

function formatDate(date: Date | null): string {
  if (!date) return '-';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function truncateFile(file: string, maxLen = 40): string {
  if (!file || file.length <= maxLen) return file || '';
  return '...' + file.slice(file.length - maxLen + 3);
}

function relatedFingerprint(rel: { filename: string; lineno?: string; source: string }): string {
  const parts = ['', rel.filename || '', rel.lineno || '', rel.source || ''].join(':');
  let hash = 0;
  for (let i = 0; i < parts.length; i++) {
    hash = ((hash << 5) - hash + parts.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
}

function navigateToRelatedError(rel: { message: string; filename: string; lineno?: string; source: string }) {
  router.push({
    name: 'error-detail',
    params: { fingerprint: relatedFingerprint(rel) },
    query: {
      message: rel.message,
      filename: rel.filename || undefined,
      source: rel.source || undefined,
    }
  });
}

// Load everything on mount and when project/date changes
onMounted(async () => {
  await loadErrorDetail();
  if (error.value) {
    loadSessions();
    loadTrend();
    loadRelatedErrors();
  }
});

watch([dateRangeParams, filterParams], async () => {
  await loadErrorDetail();
  if (error.value) {
    loadSessions();
    loadTrend();
    loadRelatedErrors();
  }
});
</script>

<template>
  <div class="h-full flex flex-col overflow-auto custom-scrollbar pb-4">
    <!-- Teleport: badges + title into filter bar area -->
    <Teleport v-if="error" to="#tab-filters">
      <div class="flex items-center gap-2 min-w-0">
        <Badge :variant="error.source === 'server' ? 'purple' : 'blue'" size="xs" class="flex-shrink-0">{{ error.source === 'server' ? 'Server' : 'Client' }}</Badge>
        <span v-if="error.error_class" class="text-2xs px-1.5 py-0.5 rounded font-medium bg-surface-alt text-text-secondary font-mono flex-shrink-0">{{ error.error_class }}</span>
        <span v-if="error.severity" class="text-2xs px-1.5 py-0.5 rounded font-bold flex-shrink-0" :class="severityColor(error.severity).text + ' ' + (error.severity === 'fatal' ? 'bg-error-bg-subtle' : error.severity === 'warning' ? 'bg-warning-bg-subtle' : 'bg-warning-bg-subtle')">{{ error.severity }}</span>
        <span v-if="error.http_status" class="text-2xs px-1.5 py-0.5 rounded font-bold bg-error-bg-subtle text-error-text flex-shrink-0">HTTP {{ error.http_status }}</span>
        <span class="text-sm font-bold text-error-text truncate" :title="error.message">{{ error.message }}</span>
      </div>
    </Teleport>

    <!-- Teleport: back button + copy actions into tab-actions area -->
    <Teleport v-if="error" to="#tab-actions">
      <button
        @click="saveBugReportHandler(error!)"
        :disabled="bugReportSaving"
        class="text-xs px-2 py-1 rounded border transition-colors flex items-center gap-1"
        :class="bugReportSaved ? 'border-success-text/50 bg-success-text/10 text-success-text' : 'bg-surface-raised hover:bg-surface-hover text-text-secondary border-border-input'"
      >
        <svg v-if="bugReportSaving" class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" /><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
        <svg v-else-if="bugReportSaved" class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M5 13l4 4L19 7" /></svg>
        <svg v-else class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z" /><polyline points="17 21 17 13 7 13 7 21" /><polyline points="7 3 7 8 15 8" /></svg>
        {{ bugReportSaving ? 'Saving...' : bugReportSaved ? 'Saved!' : 'Save Bug Report' }}
      </button>
      <button
        v-if="error!.stack"
        @click="copyStackTrace(error!)"
        class="text-xs px-2 py-1 rounded border transition-colors flex items-center gap-1"
        :class="stackCopied ? 'border-success-text/50 bg-success-text/10 text-success-text' : 'bg-surface-raised hover:bg-surface-hover text-text-secondary border-border-input'"
      >
        <svg v-if="!stackCopied" class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" /></svg>
        <svg v-else class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M5 13l4 4L19 7" /></svg>
        {{ stackCopied ? 'Copied!' : 'Copy Stack Trace' }}
      </button>
      <ActionButton variant="secondary" size="xs" @click="goBack">
        <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M15 19l-7-7 7-7" /></svg></template>
        Back to Errors
      </ActionButton>
    </Teleport>

    <!-- Loading state -->
    <div v-if="loading" class="flex items-center justify-center py-16">
      <div class="animate-pulse text-text-faint">Loading error detail...</div>
    </div>

    <!-- Not found -->
    <div v-else-if="!error" class="flex flex-col items-center justify-center py-16 text-center">
      <div class="text-text-muted text-lg mb-1">Error not found</div>
      <div class="text-text-faint text-sm mb-4">The error could not be located in the current date range.</div>
      <ActionButton size="md" @click="goBack">
        <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 19l-7-7 7-7" /></svg></template>
        Back to Errors
      </ActionButton>
    </div>

    <!-- Error Detail Content -->
    <template v-else>
      <!-- File location -->
      <div v-if="error.filename" class="text-xs text-text-muted font-mono mb-3">
        {{ error.filename }}:{{ error.line || '?' }}{{ error.column ? ':' + error.column : '' }}
      </div>

      <!-- Summary Bar -->
      <BaseCard class="mb-3 sm:mb-4">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          <div>
            <div class="text-label mb-0.5">Occurrences</div>
            <div class="text-lg font-extrabold text-error-text">{{ formatNumber(errorSummary?.count || 0) }}</div>
          </div>
          <div>
            <div class="text-label mb-0.5">Affected Sessions</div>
            <div class="text-lg font-extrabold text-badge-purple-text">{{ formatNumber(errorSummary?.sessions || 0) }}</div>
          </div>
          <div>
            <div class="text-label mb-0.5">First Seen</div>
            <div class="text-sm font-bold text-text-secondary">{{ formatDate(errorSummary?.firstSeen || null) }}</div>
          </div>
          <div>
            <div class="text-label mb-0.5">Last Seen</div>
            <div class="text-sm font-bold text-text-secondary">{{ formatDate(errorSummary?.lastSeen || null) }}</div>
          </div>
        </div>
        <div class="flex items-center gap-3 mt-3 pt-3 border-t border-border-default text-xs text-text-muted flex-wrap">
          <span v-if="error.source">Source: <Badge :variant="error.source === 'server' ? 'purple' : 'blue'" size="xs">{{ error.source }}</Badge></span>
          <span v-if="error.error_class">Class: <span class="font-bold text-text-secondary font-mono">{{ error.error_class }}</span></span>
          <span v-if="error.severity">Severity: <span class="font-bold" :class="severityColor(error.severity).text">{{ error.severity }}</span></span>
          <span v-if="error.runtime">Runtime: <span class="font-bold text-text-secondary">{{ error.runtime }}</span></span>
          <span v-if="error.endpoint">Endpoint: <span class="font-bold text-text-secondary font-mono">{{ error.endpoint }}</span></span>
        </div>
      </BaseCard>

      <!-- Trend + Page Context (2-col) -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4 mb-3 sm:mb-4">
        <!-- Trend Sparkline -->
        <BaseCard class="lg:col-span-2">
          <div class="text-label mb-2">Error Trend</div>
          <div v-if="trendLoading" class="h-16 flex items-center justify-center">
            <div class="animate-pulse text-text-faint text-xs">Loading trend...</div>
          </div>
          <div v-else-if="trendData.length >= 2" class="h-16">
            <svg viewBox="0 0 300 60" class="w-full h-full" preserveAspectRatio="none">
              <path :d="sparklineArea" fill="currentColor" class="text-error-text/10" />
              <path :d="sparklinePath" fill="none" stroke="currentColor" stroke-width="2" class="text-error-text" />
            </svg>
            <div class="flex justify-between text-2xs text-text-faint mt-1">
              <span>{{ trendData[0]?.date }}</span>
              <span>{{ trendData[trendData.length - 1]?.date }}</span>
            </div>
          </div>
          <div v-else class="h-16 flex items-center justify-center text-text-faint text-xs">
            Not enough data for trend
          </div>
        </BaseCard>

        <!-- Page Context -->
        <BaseCard>
          <div class="text-label mb-2">Page Context</div>
          <div v-if="error.url || error.session_id" class="space-y-2">
            <div v-if="error.url">
              <div class="text-2xs text-text-muted mb-0.5">Page URL</div>
              <button
                @click="navigateToPage(error!.url)"
                class="text-sm text-primary-text hover:underline truncate block max-w-full text-left"
                :title="error.url"
              >{{ formatUrl(error.url) }}</button>
            </div>
            <div v-if="error.endpoint && error.endpoint !== error.url">
              <div class="text-2xs text-text-muted mb-0.5">Endpoint</div>
              <div class="text-sm text-text-secondary font-mono">{{ error.endpoint }}</div>
            </div>
            <div v-if="error.request_id">
              <div class="text-2xs text-text-muted mb-0.5">Request ID</div>
              <div class="text-xs text-text-muted font-mono truncate" :title="error.request_id">{{ error.request_id }}</div>
            </div>
            <div v-if="error.session_id">
              <div class="text-2xs text-text-muted mb-0.5">Session ID</div>
              <button
                @click="navigateToSession(error!.session_id!)"
                class="text-xs text-primary-text hover:underline font-mono truncate block max-w-full text-left"
                :title="error.session_id"
              >{{ error.session_id.slice(0, 16) }}...</button>
            </div>
          </div>
          <div v-else class="text-text-faint text-xs">No page context available</div>
        </BaseCard>
      </div>

      <!-- Stack Trace -->
      <BaseCard v-if="error.stack" class="mb-3 sm:mb-4">
        <div class="flex items-center gap-2 mb-2">
          <span class="text-label">Stack Trace</span>
          <span class="text-xs text-text-muted">({{ parsedFrames.length }} frames)</span>
        </div>
        <!-- Parsed frames -->
        <div v-if="parsedFrames.length > 0" class="space-y-0.5 mb-3">
          <div
            v-for="(frame, i) in parsedFrames"
            :key="i"
            class="flex items-baseline gap-2 px-2 py-1.5 rounded text-xs font-mono hover:bg-surface-hover transition-colors"
            :class="i === 0 ? 'bg-error-text/5' : ''"
          >
            <span class="text-text-faint w-5 text-right flex-shrink-0">{{ i }}</span>
            <span class="text-text-secondary font-medium">{{ frame.functionName }}</span>
            <span class="text-text-faint hidden sm:inline">at</span>
            <span class="text-primary-text truncate" :title="frame.file">{{ truncateFile(frame.file) }}</span>
            <span class="text-warning-text flex-shrink-0">:{{ frame.line }}:{{ frame.column }}</span>
          </div>
        </div>

        <!-- Raw stack toggle -->
        <button
          @click="showRawStack = !showRawStack"
          class="text-xs text-text-muted hover:text-text-primary transition-colors flex items-center gap-1"
        >
          <svg
            class="w-3 h-3 transition-transform"
            :class="showRawStack ? 'rotate-90' : ''"
            fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"
          ><path d="M9 5l7 7-7 7" /></svg>
          {{ showRawStack ? 'Hide' : 'Show' }} raw stack trace
        </button>
        <div v-if="showRawStack" class="mt-2 bg-surface-alt rounded-lg p-3 overflow-x-auto">
          <pre class="text-xs text-text-muted whitespace-pre-wrap break-all font-mono leading-relaxed">{{ error.stack }}</pre>
        </div>
      </BaseCard>

      <!-- Session Timeline -->
      <BaseCard v-if="error.session_id" class="mb-3 sm:mb-4">
        <div class="text-label mb-2">Session Events</div>
        <div class="bg-surface-alt rounded-lg p-3 max-h-[300px] overflow-y-auto overflow-x-hidden custom-scrollbar">
          <SessionTimeline :project-id="project.id" :session-id="error.session_id" :scroll-to-timestamp="error.created_at" compact />
        </div>
      </BaseCard>

      <!-- Affected Sessions -->
      <BaseCard class="mb-3 sm:mb-4">
        <div class="flex items-center gap-2 mb-2">
          <span class="text-label">Affected Sessions</span>
          <span v-if="!sessionsLoading" class="text-xs text-text-muted">({{ affectedSessions.length }})</span>
          <svg v-if="sessionsLoading" class="w-3.5 h-3.5 animate-spin text-text-faint" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" /><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
        </div>
        <div v-if="sessionsLoading" class="text-xs text-text-faint py-2">Loading sessions...</div>
        <div v-else-if="affectedSessions.length === 0" class="text-xs text-text-faint py-2">No affected sessions found in this date range.</div>
        <div v-else class="space-y-1.5 max-h-64 overflow-y-auto custom-scrollbar">
          <button
            v-for="sess in affectedSessions"
            :key="sess.session_id"
            @click="navigateToSession(sess.session_id)"
            class="w-full text-left px-3 py-2 bg-surface-alt hover:bg-surface-hover rounded-lg transition-colors group"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-mono text-primary-text group-hover:underline truncate">{{ sess.session_id.slice(0, 12) }}...</span>
              <span class="text-2xs text-text-faint whitespace-nowrap">{{ sess.error_count }} error{{ sess.error_count !== 1 ? 's' : '' }}</span>
            </div>
            <div class="flex items-center gap-3 mt-1 text-2xs text-text-muted">
              <span v-if="sess.entry_page" class="truncate max-w-[200px]" :title="sess.entry_page">{{ formatUrl(sess.entry_page || '') }}</span>
              <span v-if="sess.duration_seconds != null">{{ sess.duration_seconds }}s</span>
            </div>
          </button>
        </div>
      </BaseCard>

      <!-- Related Errors -->
      <BaseCard>
        <div class="flex items-center gap-2 mb-2">
          <span class="text-label">Related Errors</span>
          <span v-if="!relatedLoading" class="text-xs text-text-muted">({{ relatedErrors.length }})</span>
          <svg v-if="relatedLoading" class="w-3.5 h-3.5 animate-spin text-text-faint" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" /><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
        </div>
        <div v-if="relatedLoading" class="text-xs text-text-faint py-2">Loading related errors...</div>
        <div v-else-if="relatedErrors.length === 0" class="text-xs text-text-faint py-2">No related errors found (same file).</div>
        <div v-else class="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar">
          <button
            v-for="rel in relatedErrors"
            :key="rel.message"
            @click="navigateToRelatedError(rel)"
            class="w-full text-left flex items-center justify-between gap-2 px-3 py-2 bg-surface-alt hover:bg-surface-hover rounded-lg transition-colors group"
          >
            <div class="min-w-0 flex-1">
              <div class="text-xs text-error-text truncate group-hover:underline" :title="rel.message">{{ rel.message }}</div>
              <div class="text-2xs text-text-faint font-mono mt-0.5">{{ rel.filename }}{{ rel.lineno ? ':' + rel.lineno : '' }}</div>
            </div>
            <div class="flex items-center gap-2 flex-shrink-0">
              <span class="text-xs font-bold text-error-text">{{ formatNumber(rel.count) }}</span>
              <Badge :variant="rel.source === 'server' ? 'purple' : 'blue'" size="xs">{{ rel.source === 'server' ? 'S' : 'C' }}</Badge>
            </div>
          </button>
        </div>
      </BaseCard>
    </template>
  </div>
</template>
