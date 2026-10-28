export const HUNG_BUILD_CLEANUP_JOB_TYPE = 'hung-build-cleanup';
export const DEFAULT_HUNG_BUILD_MAX_AGE_HOURS = 24;

export function isHungBuildCleanupJobType(jobType: string): boolean {
  return jobType === HUNG_BUILD_CLEANUP_JOB_TYPE;
}

export function parseHungBuildCleanupPayload(payload: unknown): { maxAgeHours: number } {
  if (payload != null && (typeof payload !== 'object' || Array.isArray(payload))) {
    throw new Error('maxAgeHours must be a positive whole number');
  }
  const raw = (payload as { maxAgeHours?: unknown } | null)?.maxAgeHours;
  const maxAgeHours = raw === undefined ? DEFAULT_HUNG_BUILD_MAX_AGE_HOURS : raw;
  if (typeof maxAgeHours !== 'number' || !Number.isSafeInteger(maxAgeHours) || maxAgeHours < 1
    || maxAgeHours > 8760) {
    throw new Error('maxAgeHours must be a whole number between 1 and 8760');
  }
  return { maxAgeHours };
}

export function readHungBuildMaxAgeHours(payload: Record<string, unknown> | null | undefined): number {
  try {
    return parseHungBuildCleanupPayload(payload).maxAgeHours;
  } catch {
    return DEFAULT_HUNG_BUILD_MAX_AGE_HOURS;
  }
}

export type HungBuildCleanupResult = {
  scanned: number;
  timedOut: number;
  skipped: number;
  currentRunsUpdated: number;
  maxAgeHours: number;
  cutoff: string;
};
