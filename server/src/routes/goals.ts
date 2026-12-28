import type { FastifyInstance } from 'fastify';
import { query, withTransaction } from '../db.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';
import { internalError, badRequest, notFound, forbidden } from '../utils/errors.js';
import { validateDateRange, escapeLikePattern, validateUUID } from '../utils/validation.js';
import { parseFilterParams, buildFilterClause } from '../utils/filters.js';

const VALID_GOAL_TYPES = ['pageview', 'click', 'custom_event'] as const;
const VALID_MATCH_MODES = ['exact', 'contains', 'regex'] as const;
const MAX_GOALS_PER_PROJECT = 50;
const MAX_REGEX_LENGTH = 200;

type GoalType = typeof VALID_GOAL_TYPES[number];
type MatchMode = typeof VALID_MATCH_MODES[number];

interface GoalRow {
  id: string;
  project_id: string;
  name: string;
  goal_type: GoalType;
  match_pattern: string;
  match_mode: MatchMode;
  target: number | null;
  completed_at: string | null;
  created_at: string;
}

interface GoalWithStats extends GoalRow {
  conversions: number;
  conversion_rate: number;
  trend: Array<{ date: string; count: number }>;
}

/**
 * Build the WHERE clause fragment and parameter for matching events against a goal.
 * Returns { filter, params } where filter is a SQL fragment using positional params
 * starting from `paramOffset`.
 */
function buildGoalMatchFilter(
  goal: GoalRow,
  paramOffset: number
): { filter: string; params: unknown[] } {
  const params: unknown[] = [];
  let typeFilter: string;
  let matchColumn: string;

  switch (goal.goal_type) {
    case 'pageview': {
      typeFilter = `event_type = 'pageview'`;
      matchColumn = `payload->>'url'`;
      break;
    }
    case 'click': {
      typeFilter = `event_type = 'click'`;
      matchColumn = `element_selector`;
      break;
    }
    case 'custom_event': {
      typeFilter = `event_type = 'custom'`;
      matchColumn = `payload->>'name'`;
      break;
    }
    default: {
      throw new Error(`Unknown goal type: ${goal.goal_type}`);
    }
  }

  let matchFilter: string;
  switch (goal.match_mode) {
    case 'exact': {
      matchFilter = `${matchColumn} = $${paramOffset}`;
      params.push(goal.match_pattern);
      break;
    }
    case 'contains': {
      const escaped = escapeLikePattern(goal.match_pattern);
      matchFilter = `${matchColumn} LIKE $${paramOffset}`;
      params.push(`%${escaped}%`);
      break;
    }
    case 'regex': {
      matchFilter = `${matchColumn} ~ $${paramOffset}`;
      params.push(goal.match_pattern);
      break;
    }
    default: {
      throw new Error(`Unknown match mode: ${goal.match_mode}`);
    }
  }

  return {
    filter: `${typeFilter} AND ${matchFilter}`,
    params,
  };
}

/** Register goal CRUD and conversion tracking routes. */
export default async function goalsRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /goals/:projectId - List goals with conversion stats and daily trend. Auth required.
   * @param {string} params.projectId - Project UUID
   * @param {string} [query.startDate] - Filter start date
   * @param {string} [query.endDate] - Filter end date
   * @returns {{ data: GoalWithStats[] }}
   * @throws {400} Invalid date range; {403} No access */
  fastify.get<{
    Params: { projectId: string };
    Querystring: { startDate?: string; endDate?: string };
  }>('/goals/:projectId', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const filters = parseFilterParams(request.query as Record<string, unknown>);

      // Fetch all goals for this project
      const goalsResult = await query(
        'SELECT id, project_id, name, goal_type, match_pattern, match_mode, target, completed_at, created_at FROM goals WHERE project_id = $1 ORDER BY created_at DESC',
        [projectId]
      );

      const goals: GoalRow[] = goalsResult.rows;

      if (goals.length === 0) {
        return { data: [] };
      }

      // Build date filter params
      const dateValues: unknown[] = [];
      if (dateValidation.valid && dateValidation.start) {
        dateValues.push(dateValidation.start.toISOString());
      }
      if (dateValidation.valid && dateValidation.end) {
        dateValues.push(dateValidation.end.toISOString());
      }

      // Get total unique sessions in the period for conversion rate
      const sessionParams: unknown[] = [projectId];
      let sessionDateFilter = '';
      let sessionParamIdx = 2;
      if (dateValidation.valid && dateValidation.start) {
        sessionDateFilter += ` AND created_at >= $${sessionParamIdx}`;
        sessionParams.push(dateValidation.start.toISOString());
        sessionParamIdx++;
      }
      if (dateValidation.valid && dateValidation.end) {
        sessionDateFilter += ` AND created_at < $${sessionParamIdx}`;
        sessionParams.push(dateValidation.end.toISOString());
        sessionParamIdx++;
      }
      const sessionFilterResult = buildFilterClause(filters, sessionParamIdx);
      sessionDateFilter += sessionFilterResult.filterClause;
      sessionParams.push(...sessionFilterResult.filterParams);

      const sessionsResult = await query(
        `SELECT COUNT(DISTINCT session_id) as count FROM events WHERE project_id = $1${sessionDateFilter}`,
        sessionParams
      );
      const totalSessions = Number.parseInt(sessionsResult.rows[0]?.count || '0', 10);

      // Batch all goal stats into two queries (conversions + trends) instead of N queries
      // Build UNION ALL subqueries for each goal
      const allParams: unknown[] = [projectId];
      let paramIdx = 2;
      const countSubqueries: string[] = [];
      const trendSubqueries: string[] = [];

      for (const goal of goals) {
        const goalIdParam = paramIdx;
        allParams.push(goal.id);
        paramIdx++;

        const matchResult = buildGoalMatchFilter(goal, paramIdx);
        allParams.push(...matchResult.params);
        paramIdx += matchResult.params.length;

        let dateFilter = '';
        if (dateValidation.valid && dateValidation.start) {
          dateFilter += ` AND created_at >= $${paramIdx}`;
          allParams.push(dateValidation.start.toISOString());
          paramIdx++;
        }
        if (dateValidation.valid && dateValidation.end) {
          dateFilter += ` AND created_at < $${paramIdx}`;
          allParams.push(dateValidation.end.toISOString());
          paramIdx++;
        }
        const filterResult = buildFilterClause(filters, paramIdx);
        dateFilter += filterResult.filterClause;
        allParams.push(...filterResult.filterParams);
        paramIdx += filterResult.filterParams.length;

        countSubqueries.push(
          `SELECT $${goalIdParam}::uuid as goal_id, COUNT(DISTINCT session_id) as total_count FROM events WHERE project_id = $1 AND ${matchResult.filter}${dateFilter}`
        );
        trendSubqueries.push(
          `SELECT * FROM (SELECT $${goalIdParam}::uuid as goal_id, to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as date, COUNT(DISTINCT session_id) as daily_count FROM events WHERE project_id = $1 AND ${matchResult.filter}${dateFilter} GROUP BY 1, 2 ORDER BY 2 DESC LIMIT 7) t`
        );
      }

      // Execute both batch queries in a single transaction with statement timeout
      const [countResult, trendResult] = await withTransaction(async (client) => {
        await client.query("SET LOCAL statement_timeout = '5s'");
        const counts = await client.query(countSubqueries.join(' UNION ALL '), allParams);
        const trends = await client.query(trendSubqueries.join(' UNION ALL '), allParams);
        return [counts, trends] as const;
      });

      // Index results by goal_id for fast lookup
      const countsByGoal = new Map<string, number>();
      for (const row of countResult.rows) {
        countsByGoal.set(row.goal_id, Number.parseInt(row.total_count || '0', 10));
      }

      const trendsByGoal = new Map<string, Array<{ date: string; count: number }>>();
      for (const row of trendResult.rows) {
        const goalId = row.goal_id;
        if (!trendsByGoal.has(goalId)) {
          trendsByGoal.set(goalId, []);
        }
        trendsByGoal.get(goalId)!.push({
          date: row.date,
          count: Number.parseInt(row.daily_count, 10),
        });
      }

      const goalsWithStats: GoalWithStats[] = goals.map((goal) => {
        const conversions = countsByGoal.get(goal.id) || 0;
        const trend = (trendsByGoal.get(goal.id) || []).toReversed(); // Chronological order for sparkline

        const conversionRate = totalSessions > 0
          ? Math.round((conversions / totalSessions) * 10000) / 100
          : 0;

        return {
          ...goal,
          conversions,
          conversion_rate: conversionRate,
          trend,
        };
      });

      return { data: goalsWithStats };
    } catch (error) {
      return internalError(request, reply, 'Error fetching goals', error);
    }
  });

  /** POST /goals/:projectId - Create a conversion goal. Auth required.
   * @param {string} params.projectId - Project UUID
   * @param {string} body.name - Goal name
   * @param {string} body.goal_type - pageview | click | custom_event
   * @param {string} body.match_pattern - Pattern to match against
   * @param {string} [body.match_mode=contains] - exact | contains | regex
   * @returns {201} {{ data: Goal }}
   * @throws {400} Validation error or max goals reached; {403} No access */
  fastify.post<{
    Params: { projectId: string };
    Body: { name: string; goal_type: string; match_pattern: string; match_mode?: string; target?: number };
  }>('/goals/:projectId', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'editor')) {
        return forbidden(reply, 'Editor role required');
      }

      const { name, goal_type, match_pattern, match_mode, target } = request.body || {};

      // Validate name
      if (!name || typeof name !== 'string' || name.trim().length === 0) {
        return badRequest(reply, 'Name is required');
      }
      if (name.trim().length > 255) {
        return badRequest(reply, 'Name must be 255 characters or less');
      }

      // Validate goal_type
      if (!goal_type || !VALID_GOAL_TYPES.includes(goal_type as GoalType)) {
        return badRequest(reply, `Invalid goal_type. Must be one of: ${VALID_GOAL_TYPES.join(', ')}`);
      }

      // Validate match_pattern
      if (!match_pattern || typeof match_pattern !== 'string' || match_pattern.trim().length === 0) {
        return badRequest(reply, 'match_pattern is required');
      }
      if (match_pattern.trim().length > 500) {
        return badRequest(reply, 'match_pattern must be 500 characters or less');
      }

      // Validate match_mode
      const resolvedMatchMode = match_mode || 'contains';
      if (!VALID_MATCH_MODES.includes(resolvedMatchMode as MatchMode)) {
        return badRequest(reply, `Invalid match_mode. Must be one of: ${VALID_MATCH_MODES.join(', ')}`);
      }

      // If regex mode, validate the regex pattern with ReDoS protection
      if (resolvedMatchMode === 'regex') {
        const trimmedPattern = match_pattern.trim();
        if (trimmedPattern.length > MAX_REGEX_LENGTH) {
          return badRequest(reply, `Regex pattern must be ${MAX_REGEX_LENGTH} characters or less`);
        }
        // Block patterns prone to catastrophic backtracking:
        // nested quantifiers like (a+)+, (a*)*  or overlapping alternation
        if (/(\+|\*|\{)\s*\)(\+|\*|\?)|\(\?[^)]*\(/.test(trimmedPattern)) {
          return badRequest(reply, 'Regex pattern contains potentially unsafe constructs (nested quantifiers)');
        }
        try {
          new RegExp(trimmedPattern);
        } catch {
          return badRequest(reply, 'Invalid regex pattern');
        }
      }

      // Validate target (optional)
      const resolvedTarget = target == null ? null : Math.floor(Number(target));
      if (resolvedTarget !== null && (Number.isNaN(resolvedTarget) || resolvedTarget < 1)) {
        return badRequest(reply, 'Target must be a positive integer');
      }

      // Enforce goal count limit per project
      const goalCount = await query(
        'SELECT COUNT(*) as count FROM goals WHERE project_id = $1',
        [projectId]
      );
      if (Number.parseInt(goalCount.rows[0]?.count || '0', 10) >= MAX_GOALS_PER_PROJECT) {
        return badRequest(reply, `Maximum of ${MAX_GOALS_PER_PROJECT} goals per project`);
      }

      const result = await query(
        `INSERT INTO goals (project_id, name, goal_type, match_pattern, match_mode, target)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [projectId, name.trim(), goal_type, match_pattern.trim(), resolvedMatchMode, resolvedTarget]
      );

      return reply.code(201).send({ data: result.rows[0] });
    } catch (error) {
      return internalError(request, reply, 'Error creating goal', error);
    }
  });

  /** DELETE /goals/:projectId/:goalId - Delete a goal. Auth required.
   * @param {string} params.projectId - Project UUID
   * @param {string} params.goalId - Goal UUID
   * @returns {{ success: boolean }}
   * @throws {400} Invalid ID; {403} No access; {404} Goal not found */
  fastify.delete<{
    Params: { projectId: string; goalId: string };
  }>('/goals/:projectId/:goalId', async (request, reply) => {
    try {
      const { projectId, goalId } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(goalId)) {
        return badRequest(reply, 'Invalid goal ID format');
      }

      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'editor')) {
        return forbidden(reply, 'Editor role required');
      }

      const result = await query(
        'DELETE FROM goals WHERE id = $1 AND project_id = $2',
        [goalId, projectId]
      );

      if ((result.rowCount ?? 0) === 0) {
        return notFound(reply, 'Goal');
      }

      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Error deleting goal', error);
    }
  });
}
