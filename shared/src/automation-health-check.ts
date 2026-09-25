export const AUTOMATION_HEALTH_CHECK_JOB_TYPE = 'test-case-automation-health-check';

export const AUTOMATION_HEALTH_CHECK_ACTOR_SUB = 'scheduled health check';

export const DEFAULT_AUTOMATION_INACTIVITY_DAYS = 14;

export const QUALIFYING_AUTOMATION_ITEM_STATUSES = [
  'passed',
  'failed',
  'error',
  'other',
  'completed',
] as const;

export type AutomationHealthCheckResult = {
  scanned: number;
  stale: number;
  flipped: number;
  healthy: number;
  unchanged: number;
  errors: number;
};

export function isAutomationHealthCheckJobType(jobType: string): boolean {
  return jobType === AUTOMATION_HEALTH_CHECK_JOB_TYPE;
}

export function readInactivityDaysFromPayload(
  payload: Record<string, unknown> | null | undefined,
): number {
  const raw = payload?.inactivityDays;
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1) {
    return raw;
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw)) {
    const parsed = Number(raw);
    if (parsed >= 1) {
      return parsed;
    }
  }
  return DEFAULT_AUTOMATION_INACTIVITY_DAYS;
}

export function validateInactivityDaysInput(raw: string): string | null {
  const inactivityDays = Number(raw);
  if (!Number.isInteger(inactivityDays) || inactivityDays < 1) {
    return 'Inactivity days must be a whole number of at least 1.';
  }
  return null;
}

export function parseInactivityDaysFromPayload(payload: unknown): number {
  if (payload === null || payload === undefined) {
    return DEFAULT_AUTOMATION_INACTIVITY_DAYS;
  }
  if (typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('inactivityDays must be an integer >= 1');
  }
  const raw = (payload as { inactivityDays?: unknown }).inactivityDays;
  if (raw === undefined || raw === null) {
    return DEFAULT_AUTOMATION_INACTIVITY_DAYS;
  }
  const value = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error('inactivityDays must be an integer >= 1');
  }
  return value;
}

export function normalizeAutomationHealthCheckPayload(
  payload: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const inactivityDays = parseInactivityDaysFromPayload(payload ?? {});
  return { inactivityDays };
}

export function formatAutomationHealthCheckResult(
  result: AutomationHealthCheckResult | null | undefined,
): string {
  if (!result) return '-';
  return `scanned ${result.scanned}, stale ${result.stale}, flipped ${result.flipped}, healthy ${result.healthy}, unchanged ${result.unchanged}, errors ${result.errors}`;
}
