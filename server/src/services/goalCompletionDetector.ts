/**
 * Goal Completion Detector — background periodic checker.
 *
 * Runs every 5 minutes, checks all goals that have a target set but
 * haven't been completed yet. Counts current conversions and fires
 * `goal:completed` webhook when the target is reached.
 */
import { query } from '../db.js';
import { dispatchWebhook } from './webhookDispatcher.js';
import { createServiceLogger } from '../utils/logger.js';
import * as serviceHealth from './serviceHealth.js';

const log = createServiceLogger('goal-completion');

const CHECK_INTERVAL_MS = 5 * 60 * 1000;   // 5 minutes
const STARTUP_DELAY_MS = 45 * 1000;         // 45s after startup

let intervalId: ReturnType<typeof setInterval> | null = null;
let startupTimeoutId: ReturnType<typeof setTimeout> | null = null;

// ---------------------------------------------------------------------------
// Goal matching SQL helpers (mirrored from goals routes)
// ---------------------------------------------------------------------------

interface GoalRow {
  id: string;
  project_id: string;
  name: string;
  goal_type: string;
  match_pattern: string;
  match_mode: string;
  target: number;
}

function buildMatchFilter(goal: GoalRow): { typeFilter: string; matchFilter: string } {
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
      matchFilter = `${matchColumn} = $2`;
      break;
    }
    case 'contains': {
      matchFilter = `${matchColumn} LIKE $2`;
      break;
    }
    case 'regex': {
      matchFilter = `${matchColumn} ~ $2`;
      break;
    }
    default: {
      matchFilter = `${matchColumn} LIKE $2`;
    }
  }

  return { typeFilter, matchFilter };
}

function getMatchParam(goal: GoalRow): string {
  if (goal.match_mode === 'contains') {
    const escaped = goal.match_pattern.replaceAll(/[\\%_]/g, '\\$&');
    return `%${escaped}%`;
  }
  return goal.match_pattern;
}

// ---------------------------------------------------------------------------
// Core check
// ---------------------------------------------------------------------------

async function checkGoalCompletions(): Promise<void> {
  try {
    // Find all goals with a target that haven't been completed yet
    const goalsResult = await query(`
      SELECT id, project_id, name, goal_type, match_pattern, match_mode, target
      FROM goals
      WHERE target IS NOT NULL AND completed_at IS NULL
    `);

    if (goalsResult.rows.length === 0) {
      serviceHealth.report('goalCompletionDetector');
      return;
    }

    for (const goal of goalsResult.rows as GoalRow[]) {
      try {
        const { typeFilter, matchFilter } = buildMatchFilter(goal);
        const matchParam = getMatchParam(goal);

        const countResult = await query(
          `SELECT COUNT(*) as count FROM events
           WHERE project_id = $1 AND ${typeFilter} AND ${matchFilter}`,
          [goal.project_id, matchParam]
        );

        const conversions = Number.parseInt(countResult.rows[0]?.count || '0', 10);

        if (conversions >= goal.target) {
          // Mark as completed
          await query(
            'UPDATE goals SET completed_at = NOW() WHERE id = $1 AND completed_at IS NULL',
            [goal.id]
          );

          log.info({ goalId: goal.id, goalName: goal.name, conversions, target: goal.target }, 'Goal completed');

          dispatchWebhook(
            goal.project_id,
            'goal:completed',
            `Goal "${goal.name}" reached its target of ${goal.target} conversions`,
            { goalId: goal.id, goalName: goal.name, conversions, target: goal.target }
          ).catch(error => log.error({ err: error }, 'Webhook dispatch error'));
        }
      } catch (error) {
        log.error({ err: error, goalId: goal.id }, 'Failed to check goal');
      }
    }
    serviceHealth.report('goalCompletionDetector');
  } catch (error) {
    serviceHealth.reportError('goalCompletionDetector', error);
    log.error({ err: error }, 'Goal completion check failed');
  }
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

/** Start the periodic goal completion detection background checker. */
export function startGoalCompletionDetector(): void {
  startupTimeoutId = setTimeout(() => {
    void checkGoalCompletions();
    startupTimeoutId = null;
  }, STARTUP_DELAY_MS);

  intervalId = setInterval(() => void checkGoalCompletions(), CHECK_INTERVAL_MS);

  log.info({}, 'Detector started (runs every 5m, first run in 45s)');
}

/** Stop the goal completion detection background checker and cancel pending timers. */
export function stopGoalCompletionDetector(): void {
  if (startupTimeoutId) {
    clearTimeout(startupTimeoutId);
    startupTimeoutId = null;
  }
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
