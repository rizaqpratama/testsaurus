export const GITHUB_TEST_RUN_DISPATCH_JOB_TYPE = 'github-test-run-dispatch';

/** Cron weekday: 0 = Sunday … 6 = Saturday */
export type GithubDispatchScheduleWeekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type GithubDispatchScheduleFrequency = 'daily' | 'weekly' | 'specific_days';

export interface GithubDispatchScheduleRecurrence {
  frequency: GithubDispatchScheduleFrequency;
  /** Required when frequency is weekly */
  weekday?: GithubDispatchScheduleWeekday;
  /** Required when frequency is specific_days; at least one day */
  weekdays?: GithubDispatchScheduleWeekday[];
  /** Local time of day in HH:mm (24h) */
  time: string;
  timezone: string;
}

export interface GithubTestRunDispatchPayload {
  projectId: number;
  testRunId: number;
  actorUserId: number;
}

export interface GithubTestRunDispatchExecutionResult {
  skipped?: boolean;
  reason?: 'overlapping_in_flight' | 'dispatched';
  testRunId: number;
  executionIndex?: number;
  projectId?: number;
}

export interface GithubDispatchScheduleExecution {
  id: string;
  scheduleId: string;
  status: 'running' | 'completed' | 'failed';
  startedAt: string | Date;
  finishedAt: string | Date | null;
  result: GithubTestRunDispatchExecutionResult | null;
  error: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface GithubDispatchSchedule {
  scheduleId: string;
  testRunId: number;
  projectId: number;
  actorUserId: number;
  recurrence: GithubDispatchScheduleRecurrence;
  cronExpression: string;
  timezone: string;
  isEnabled: boolean;
  executionCount: number;
  lastRunAt: string | Date | null;
  nextRunAt: string | Date | null;
  lastErrorAt: string | Date | null;
  lastErrorMessage: string | null;
  lastExecution: GithubDispatchScheduleExecution | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface UpsertGithubDispatchSchedulePayload {
  recurrence: GithubDispatchScheduleRecurrence;
  isEnabled?: boolean;
}

export interface UpdateGithubDispatchSchedulePayload extends Partial<UpsertGithubDispatchSchedulePayload> {}

export function isGithubTestRunDispatchJobType(jobType: string): boolean {
  return jobType === GITHUB_TEST_RUN_DISPATCH_JOB_TYPE;
}

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseScheduleTime(time: string): { hour: number; minute: number } {
  const match = TIME_PATTERN.exec(time.trim());
  if (!match) {
    throw new Error('time must be HH:mm in 24-hour format');
  }
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

function assertWeekday(value: unknown, field: string): GithubDispatchScheduleWeekday {
  const day = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(day) || day < 0 || day > 6) {
    throw new Error(`${field} must be an integer from 0 (Sunday) to 6 (Saturday)`);
  }
  return day as GithubDispatchScheduleWeekday;
}

export function validateGithubDispatchScheduleRecurrence(
  recurrence: GithubDispatchScheduleRecurrence,
): void {
  parseScheduleTime(recurrence.time);
  if (!recurrence.timezone?.trim()) {
    throw new Error('timezone is required');
  }

  switch (recurrence.frequency) {
    case 'daily':
      return;
    case 'weekly': {
      if (recurrence.weekday === undefined || recurrence.weekday === null) {
        throw new Error('weekday is required for weekly schedules');
      }
      assertWeekday(recurrence.weekday, 'weekday');
      return;
    }
    case 'specific_days': {
      const days = recurrence.weekdays;
      if (!Array.isArray(days) || days.length === 0) {
        throw new Error('weekdays must include at least one day for specific_days schedules');
      }
      const normalized = [...new Set(days.map((day) => assertWeekday(day, 'weekdays')))].sort((a, b) => a - b);
      if (normalized.length !== days.length) {
        throw new Error('weekdays must not contain duplicates');
      }
      return;
    }
    default:
      throw new Error('frequency must be daily, weekly, or specific_days');
  }
}

export function compileGithubDispatchCronExpression(recurrence: GithubDispatchScheduleRecurrence): string {
  validateGithubDispatchScheduleRecurrence(recurrence);
  const { hour, minute } = parseScheduleTime(recurrence.time);

  switch (recurrence.frequency) {
    case 'daily':
      return `${minute} ${hour} * * *`;
    case 'weekly':
      return `${minute} ${hour} * * ${assertWeekday(recurrence.weekday!, 'weekday')}`;
    case 'specific_days': {
      const days = [...new Set(recurrence.weekdays!.map((day) => assertWeekday(day, 'weekdays')))].sort(
        (a, b) => a - b,
      );
      return `${minute} ${hour} * * ${days.join(',')}`;
    }
    default:
      throw new Error('frequency must be daily, weekly, or specific_days');
  }
}

export function parseGithubTestRunDispatchPayload(payload: unknown): GithubTestRunDispatchPayload {
  if (payload === null || payload === undefined || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('payload must include projectId, testRunId, and actorUserId');
  }
  const raw = payload as Record<string, unknown>;
  const projectId = Number(raw.projectId);
  const testRunId = Number(raw.testRunId);
  const actorUserId = Number(raw.actorUserId);
  if (!Number.isInteger(projectId) || projectId <= 0) {
    throw new Error('projectId must be a positive integer');
  }
  if (!Number.isInteger(testRunId) || testRunId <= 0) {
    throw new Error('testRunId must be a positive integer');
  }
  if (!Number.isInteger(actorUserId) || actorUserId <= 0) {
    throw new Error('actorUserId must be a positive integer');
  }
  return { projectId, testRunId, actorUserId };
}

export function normalizeGithubTestRunDispatchPayload(
  payload: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const normalized = parseGithubTestRunDispatchPayload(payload ?? {});
  const result: Record<string, unknown> = { ...normalized };
  const recurrence = (payload ?? {}).recurrence;
  if (recurrence !== undefined) {
    result.recurrence = recurrence;
  }
  return result;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function formatGithubDispatchScheduleRecurrence(recurrence: GithubDispatchScheduleRecurrence): string {
  const { hour, minute } = parseScheduleTime(recurrence.time);
  const timeLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  switch (recurrence.frequency) {
    case 'daily':
      return `Daily · ${timeLabel}`;
    case 'weekly':
      return `Weekly · ${WEEKDAY_LABELS[assertWeekday(recurrence.weekday!, 'weekday')]} · ${timeLabel}`;
    case 'specific_days': {
      const days = recurrence.weekdays!.map((day) => WEEKDAY_LABELS[assertWeekday(day, 'weekdays')]).join('/');
      return `${days} · ${timeLabel}`;
    }
    default:
      return timeLabel;
  }
}

export function formatGithubDispatchScheduleLastFire(
  execution: GithubDispatchScheduleExecution | null | undefined,
): string {
  if (!execution) return 'Never';
  if (execution.status === 'failed') {
    return execution.error ? `Failed — ${execution.error}` : 'Failed';
  }
  if (execution.result?.skipped && execution.result.reason === 'overlapping_in_flight') {
    return 'Skipped — build already in flight';
  }
  if (execution.status === 'completed' && execution.result?.reason === 'dispatched') {
    const index = execution.result.executionIndex;
    return index ? `Dispatched Execution #${index}` : 'Dispatched';
  }
  return execution.status === 'completed' ? 'Completed' : execution.status;
}
