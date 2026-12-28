import type { FastifyInstance } from 'fastify';
import { query, withTransaction } from '../../db.js';
import { authenticate, type AuthRequest } from '../../middleware/auth.js';
import { checkProjectAccess } from '../../middleware/project-access.js';
import { internalError, badRequest, notFound } from '../../utils/errors.js';
import { validateDateRange, validateUUID } from '../../utils/validation.js';
import { cacheKey, withCache } from '../../cache.js';
import { parseFilterParams, buildFilterClause, filterHash } from '../../utils/filters.js';
import type { StatsFilter } from '../../../../shared/types.js';

interface FunnelStep {
  type: 'pageview' | 'click' | 'custom' | 'form';
  match: string;
  matchMode?: 'exact' | 'contains';
  label?: string;
}

interface FunnelStepResult {
  name: string;
  count: number;
  rate: number;
  dropoff: number;
}

interface FunnelResult {
  totalSessions: number;
  steps: FunnelStepResult[];
  overallConversion: number;
  medianTimeToConvert: number | null;
  timeBetweenSteps: (number | null)[];
}

/**
 * Build a SQL WHERE clause fragment for matching a single funnel step.
 * Returns the clause, params consumed, and next available param index.
 */
function buildStepFilter(
  step: FunnelStep,
  alias: string,
  paramIdx: number
): { clause: string; params: unknown[]; nextIdx: number } {
  const mode = step.matchMode || 'contains';
  const matchParam = mode === 'exact' ? step.match : `%${step.match}%`;

  switch (step.type) {
    case 'pageview': {
      return {
        clause: `${alias}.event_type = 'pageview' AND ${alias}.payload->>'url' ${mode === 'exact' ? '=' : 'LIKE'} $${paramIdx}`,
        params: [matchParam],
        nextIdx: paramIdx + 1,
      };
    }
    case 'click': {
      return {
        clause: `${alias}.event_type = 'click' AND (${alias}.element_selector ${mode === 'exact' ? '=' : 'LIKE'} $${paramIdx} OR ${alias}.payload->>'text' ${mode === 'exact' ? '=' : 'LIKE'} $${paramIdx})`,
        params: [matchParam],
        nextIdx: paramIdx + 1,
      };
    }
    case 'custom': {
      // Custom events always use exact name match
      return {
        clause: `${alias}.event_type = 'custom' AND ${alias}.payload->>'name' = $${paramIdx}`,
        params: [step.match],
        nextIdx: paramIdx + 1,
      };
    }
    case 'form': {
      return {
        clause: `${alias}.event_type = 'form' AND ${alias}.payload->>'action' = 'submit' AND (${alias}.payload->>'formName' ${mode === 'exact' ? '=' : 'LIKE'} $${paramIdx} OR ${alias}.payload->>'formId' ${mode === 'exact' ? '=' : 'LIKE'} $${paramIdx})`,
        params: [matchParam],
        nextIdx: paramIdx + 1,
      };
    }
    default: {
      return { clause: 'FALSE', params: [], nextIdx: paramIdx };
    }
  }
}

function validateSteps(steps: unknown): steps is FunnelStep[] {
  if (!Array.isArray(steps)) return false;
  if (steps.length < 2 || steps.length > 10) return false;
  const validTypes = new Set(['pageview', 'click', 'custom', 'form']);
  const validMatchModes = new Set(['exact', 'contains']);
  return steps.every(s =>
    s && typeof s === 'object' &&
    typeof s.type === 'string' && validTypes.has(s.type) &&
    typeof s.match === 'string' && s.match.length > 0 && s.match.length <= 500 &&
    (s.label === undefined || (typeof s.label === 'string' && s.label.length <= 255)) &&
    (s.matchMode === undefined || validMatchModes.has(s.matchMode))
  );
}

async function runFunnelAnalysis(
  projectId: string,
  steps: FunnelStep[],
  timeWindowSeconds: number,
  startDate?: string,
  endDate?: string,
  filters?: StatsFilter
): Promise<FunnelResult> {
  const emptyResult: FunnelResult = {
    totalSessions: 0,
    steps: steps.map((s, i) => ({ name: s.label || `Step ${i + 1}: ${s.type} - ${s.match}`, count: 0, rate: 0, dropoff: 0 })),
    overallConversion: 0,
    medianTimeToConvert: null,
    timeBetweenSteps: Array.from<number | null>({length: steps.length - 1}).fill(null),
  };

  const dateValidation = validateDateRange(startDate, endDate);

  // $1 = projectId, $2 = timeWindowSeconds
  const allParams: unknown[] = [projectId, timeWindowSeconds];
  let paramIdx = 3;

  // Date filter fragments (applied to all CTEs)
  let dateFilter = '';
  if (dateValidation.valid && dateValidation.start) {
    dateFilter += ` AND e.created_at >= $${paramIdx}`;
    allParams.push(dateValidation.start.toISOString());
    paramIdx++;
  }
  if (dateValidation.valid && dateValidation.end) {
    dateFilter += ` AND e.created_at < $${paramIdx}`;
    allParams.push(dateValidation.end.toISOString());
    paramIdx++;
  }

  // Segment filter (applied only to step 0)
  let segmentFilter = '';
  if (filters) {
    const { filterClause, filterParams } = buildFilterClause(filters, paramIdx);
    segmentFilter = filterClause;
    allParams.push(...filterParams);
    paramIdx += filterParams.length;
  }

  // Build CTEs — one per funnel step
  const ctes: string[] = [];

  for (const [i, step_] of steps.entries()) {
    const step = step_!;
    const { clause, params, nextIdx } = buildStepFilter(step, 'e', paramIdx);
    allParams.push(...params);
    paramIdx = nextIdx;

    if (i === 0) {
      // First step: filter by project, step match, date range, and segment
      ctes.push(
        `step_0 AS (\n` +
        `  SELECT e.session_id, MIN(e.created_at) AS matched_at\n` +
        `  FROM events e\n` +
        `  WHERE e.project_id = $1 AND ${clause}${dateFilter}${segmentFilter}\n` +
        `  GROUP BY e.session_id\n` +
        `  LIMIT 50000\n` +
        `)`
      );
    } else {
      // Subsequent steps: join previous step, enforce ordering + time window from step 0
      const s0Join = i > 1 ? `JOIN step_0 s0 ON e.session_id = s0.session_id\n  ` : '';
      const twRef = i > 1 ? 's0' : 'prev';
      ctes.push(
        `step_${i} AS (\n` +
        `  SELECT e.session_id, MIN(e.created_at) AS matched_at\n` +
        `  FROM events e\n` +
        `  JOIN step_${i - 1} prev ON e.session_id = prev.session_id\n` +
        `  ${s0Join}WHERE e.project_id = $1 AND ${clause}\n` +
        `    AND e.created_at > prev.matched_at\n` +
        `    AND ($2 = 0 OR e.created_at <= ${twRef}.matched_at + INTERVAL '1 second' * $2)\n` +
        `    ${dateFilter}\n` +
        `  GROUP BY e.session_id\n` +
        `)`
      );
    }
  }

  // Build final SELECT: counts per step, median time between consecutive steps, median total time
  const selects: string[] = [];
  for (let i = 0; i < steps.length; i++) {
    selects.push(`(SELECT COUNT(*) FROM step_${i}) AS step_${i}_count`);
  }
  for (let i = 0; i < steps.length - 1; i++) {
    selects.push(
      `(SELECT PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (sn.matched_at - sp.matched_at)))` +
      ` FROM step_${i} sp JOIN step_${i + 1} sn ON sp.session_id = sn.session_id) AS time_${i}_to_${i + 1}`
    );
  }
  const lastIdx = steps.length - 1;
  selects.push(
    `(SELECT PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (slast.matched_at - sfirst.matched_at)))` +
    ` FROM step_0 sfirst JOIN step_${lastIdx} slast ON sfirst.session_id = slast.session_id) AS median_total_time`
  );

  const sql = `WITH ${ctes.join(',\n')}\nSELECT ${selects.join(',\n  ')}`;

  // Use a transaction with statement timeout to guard against expensive queries
  const result = await withTransaction(async (client) => {
    await client.query("SET LOCAL statement_timeout = '10s'");
    return client.query(sql, allParams);
  });

  const row = result.rows[0];
  if (!row) return emptyResult;

  // Parse step counts
  const stepCounts = steps.map((_, i) => Number(row[`step_${i}_count`] ?? 0));
  const totalSessions = stepCounts[0] || 0;
  if (totalSessions === 0) return emptyResult;

  const stepResults: FunnelStepResult[] = steps.map((step, i) => {
    const count = stepCounts[i]!;
    const rate = totalSessions > 0 ? Math.round((count / totalSessions) * 10000) / 100 : 0;
    const prevCount = i > 0 ? stepCounts[i - 1]! : count;
    const dropoff = prevCount > 0 ? Math.round(((prevCount - count) / prevCount) * 10000) / 100 : 0;
    return {
      name: step.label || `Step ${i + 1}: ${step.type} - ${step.match}`,
      count,
      rate,
      dropoff,
    };
  });

  const timeBetweenSteps: (number | null)[] = [];
  for (let i = 0; i < steps.length - 1; i++) {
    const val = row[`time_${i}_to_${i + 1}`];
    timeBetweenSteps.push(val == null ? null : Number(val));
  }

  const medianTimeToConvert = row.median_total_time == null ? null : Number(row.median_total_time);
  const lastStepCount = stepCounts[steps.length - 1] || 0;
  const overallConversion = totalSessions > 0 ? Math.round((lastStepCount / totalSessions) * 10000) / 100 : 0;

  return {
    totalSessions,
    steps: stepResults,
    overallConversion,
    medianTimeToConvert,
    timeBetweenSteps,
  };
}

/** Register funnel definition CRUD and multi-step conversion analysis routes. */
export default async function funnelsRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /stats/:projectId/funnels - List all saved funnel definitions for a project. Auth required.
   * @returns {{ data: Funnel[] }} */
  fastify.get<{ Params: { projectId: string } }>('/stats/:projectId/funnels', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const result = await query(
        'SELECT id, project_id, name, description, steps, time_window_seconds, strict_order, created_by, created_at, updated_at FROM funnels WHERE project_id = $1 ORDER BY created_at DESC',
        [projectId]
      );

      return { data: result.rows };
    } catch (error) {
      return internalError(request, reply, 'Error fetching funnels', error);
    }
  });

  /** POST /stats/:projectId/funnels - Create a new saved funnel definition. Auth required.
   * @param name - Funnel name (required, max 255 chars)
   * @param steps - Array of 2-10 funnel step definitions
   * @param time_window_seconds - Max seconds between first and last step (default: 1800)
   * @returns {{ data: Funnel }} 201 */
  fastify.post<{ Params: { projectId: string }; Body: { name: string; description?: string; steps: FunnelStep[]; time_window_seconds?: number; strict_order?: boolean } }>('/stats/:projectId/funnels', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { name, description, steps, time_window_seconds, strict_order } = request.body || {};

      if (!name || typeof name !== 'string' || name.trim().length === 0) {
        return badRequest(reply, 'Name is required');
      }
      if (name.trim().length > 255) {
        return badRequest(reply, 'Name must be 255 characters or less');
      }
      if (description !== undefined && (typeof description !== 'string' || description.length > 1000)) {
        return badRequest(reply, 'Description must be a string of 1000 characters or less');
      }
      if (!validateSteps(steps)) {
        return badRequest(reply, 'Steps must be an array of 2-10 valid step definitions');
      }
      if (time_window_seconds !== undefined && (typeof time_window_seconds !== 'number' || time_window_seconds < 0 || time_window_seconds > 86400)) {
        return badRequest(reply, 'time_window_seconds must be between 0 and 86400');
      }

      const result = await query(
        `INSERT INTO funnels (project_id, name, description, steps, time_window_seconds, strict_order, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [projectId, name.trim(), description || null, JSON.stringify(steps), time_window_seconds ?? 1800, strict_order ?? true, user.id]
      );

      return reply.code(201).send({ data: result.rows[0] });
    } catch (error) {
      return internalError(request, reply, 'Error creating funnel', error);
    }
  });

  /** PUT /stats/:projectId/funnels/:funnelId - Update a saved funnel definition. Auth required.
   * @param name - Optional new name
   * @param steps - Optional new step definitions (2-10 steps)
   * @returns {{ data: Funnel }} */
  fastify.put<{ Params: { projectId: string; funnelId: string }; Body: { name?: string; description?: string; steps?: FunnelStep[]; time_window_seconds?: number; strict_order?: boolean } }>('/stats/:projectId/funnels/:funnelId', async (request, reply) => {
    try {
      const { projectId, funnelId } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(funnelId)) {
        return badRequest(reply, 'Invalid funnel ID format');
      }

      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { name, description, steps, time_window_seconds, strict_order } = request.body || {};

      if (name !== undefined && (typeof name !== 'string' || name.trim().length === 0)) {
        return badRequest(reply, 'Name must be a non-empty string');
      }
      if (steps !== undefined && !validateSteps(steps)) {
        return badRequest(reply, 'Steps must be an array of 2-10 valid step definitions');
      }

      const result = await query(
        `UPDATE funnels
         SET name = COALESCE($3, name),
             description = COALESCE($4, description),
             steps = COALESCE($5, steps),
             time_window_seconds = COALESCE($6, time_window_seconds),
             strict_order = COALESCE($7, strict_order),
             updated_at = NOW()
         WHERE id = $1 AND project_id = $2
         RETURNING *`,
        [funnelId, projectId, name?.trim() ?? null, description ?? null, steps ? JSON.stringify(steps) : null, time_window_seconds ?? null, strict_order ?? null]
      );

      if ((result.rowCount ?? 0) === 0) {
        return notFound(reply, 'Funnel');
      }

      return { data: result.rows[0] };
    } catch (error) {
      return internalError(request, reply, 'Error updating funnel', error);
    }
  });

  /** DELETE /stats/:projectId/funnels/:funnelId - Delete a saved funnel definition. Auth required.
   * @returns {{ success: true }} */
  fastify.delete<{ Params: { projectId: string; funnelId: string } }>('/stats/:projectId/funnels/:funnelId', async (request, reply) => {
    try {
      const { projectId, funnelId } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(funnelId)) {
        return badRequest(reply, 'Invalid funnel ID format');
      }

      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const result = await query(
        'DELETE FROM funnels WHERE id = $1 AND project_id = $2',
        [funnelId, projectId]
      );

      if ((result.rowCount ?? 0) === 0) {
        return notFound(reply, 'Funnel');
      }

      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Error deleting funnel', error);
    }
  });

  /** POST /stats/:projectId/funnels/analyze - Run ad-hoc funnel analysis without saving. Auth required.
   * @param steps - Array of 2-10 funnel step definitions (in body)
   * @param time_window_seconds - Max seconds between first and last step (default: 1800)
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: FunnelResult }} */
  fastify.post<{ Params: { projectId: string }; Body: { steps: FunnelStep[]; time_window_seconds?: number; startDate?: string; endDate?: string; device?: string; source?: string; referrer?: string; browser?: string; entryPage?: string; eventType?: string } }>('/stats/:projectId/funnels/analyze', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { steps, time_window_seconds, startDate, endDate, ...filterFields } = request.body || {};
      const filters = parseFilterParams(filterFields as Record<string, unknown>);

      if (!validateSteps(steps)) {
        return badRequest(reply, 'Steps must be an array of 2-10 valid step definitions');
      }

      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const fHash = filterHash(filters);
      const key = cacheKey(projectId, 'funnel-analyze', { steps: JSON.stringify(steps), tw: time_window_seconds, startDate, endDate, f: fHash });
      const { data: result, cacheHit } = await withCache(key, 300_000, async () => {
        return runFunnelAnalysis(projectId, steps as FunnelStep[], time_window_seconds ?? 1800, startDate, endDate, filters);
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error analyzing funnel', error);
    }
  });

  /** GET /stats/:projectId/funnels/:funnelId/results - Run analysis on a saved funnel definition. Auth required.
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: FunnelResult }} */
  fastify.get<{ Params: { projectId: string; funnelId: string }; Querystring: { startDate?: string; endDate?: string; device?: string; source?: string; referrer?: string; browser?: string; entryPage?: string; eventType?: string } }>('/stats/:projectId/funnels/:funnelId/results', async (request, reply) => {
    try {
      const { projectId, funnelId } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(funnelId)) {
        return badRequest(reply, 'Invalid funnel ID format');
      }

      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate, ...filterFields } = request.query as Record<string, string | undefined>;
      const filters = parseFilterParams(filterFields as Record<string, unknown>);
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      // Fetch the funnel definition
      const funnelResult = await query(
        'SELECT id, project_id, name, description, steps, time_window_seconds, strict_order, created_by, created_at, updated_at FROM funnels WHERE id = $1 AND project_id = $2',
        [funnelId, projectId]
      );

      if ((funnelResult.rowCount ?? 0) === 0) {
        return notFound(reply, 'Funnel');
      }

      const funnel = funnelResult.rows[0];
      const steps: FunnelStep[] = typeof funnel.steps === 'string' ? JSON.parse(funnel.steps) : funnel.steps;

      const fHash = filterHash(filters);
      const key = cacheKey(projectId, `funnel-${funnelId}`, { startDate, endDate, f: fHash });
      const { data: result, cacheHit } = await withCache(key, 300_000, async () => {
        return runFunnelAnalysis(projectId, steps, funnel.time_window_seconds ?? 1800, startDate, endDate, filters);
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching funnel results', error);
    }
  });

  /** POST /stats/:projectId/funnels/:funnelId/compare - Compare a saved funnel across two segments. Auth required.
   * @param segmentA - Filter set for segment A
   * @param segmentB - Filter set for segment B
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { segmentA: FunnelResult; segmentB: FunnelResult } }} */
  fastify.post<{
    Params: { projectId: string; funnelId: string };
    Body: {
      segmentA: Record<string, string>;
      segmentB: Record<string, string>;
      startDate?: string;
      endDate?: string;
    };
  }>('/stats/:projectId/funnels/:funnelId/compare', async (request, reply) => {
    try {
      const { projectId, funnelId } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(funnelId)) {
        return badRequest(reply, 'Invalid funnel ID format');
      }

      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { segmentA, segmentB, startDate, endDate } = request.body || {};

      if (!segmentA || typeof segmentA !== 'object' || !segmentB || typeof segmentB !== 'object') {
        return badRequest(reply, 'segmentA and segmentB filter objects are required');
      }

      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      // Fetch the funnel definition
      const funnelResult = await query(
        'SELECT id, project_id, name, description, steps, time_window_seconds, strict_order, created_by, created_at, updated_at FROM funnels WHERE id = $1 AND project_id = $2',
        [funnelId, projectId]
      );

      if ((funnelResult.rowCount ?? 0) === 0) {
        return notFound(reply, 'Funnel');
      }

      const funnel = funnelResult.rows[0];
      const steps: FunnelStep[] = typeof funnel.steps === 'string' ? JSON.parse(funnel.steps) : funnel.steps;
      const tw = funnel.time_window_seconds ?? 1800;

      const filtersA = parseFilterParams(segmentA as Record<string, unknown>);
      const filtersB = parseFilterParams(segmentB as Record<string, unknown>);

      const fHashA = filterHash(filtersA);
      const fHashB = filterHash(filtersB);

      const keyA = cacheKey(projectId, `funnel-${funnelId}-cmp-a`, { startDate, endDate, f: fHashA });
      const keyB = cacheKey(projectId, `funnel-${funnelId}-cmp-b`, { startDate, endDate, f: fHashB });

      const [resultA, resultB] = await Promise.all([
        withCache(keyA, 300_000, () => runFunnelAnalysis(projectId, steps, tw, startDate, endDate, filtersA)),
        withCache(keyB, 300_000, () => runFunnelAnalysis(projectId, steps, tw, startDate, endDate, filtersB)),
      ]);

      return {
        data: {
          segmentA: resultA.data,
          segmentB: resultB.data,
        },
      };
    } catch (error) {
      return internalError(request, reply, 'Error comparing funnel segments', error);
    }
  });
}
