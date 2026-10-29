'use client';

import { useEffect } from 'react';
import type { TestRunStatus } from '@/types';

const IN_FLIGHT_STATUSES = new Set<TestRunStatus>(['pending', 'running', 'ingesting', 'stopping']);
const POLL_INTERVAL_MS = 30_000;

export function isAutomatedRunInFlight(status: TestRunStatus, isCurrentSelected: boolean): boolean {
  return isCurrentSelected && IN_FLIGHT_STATUSES.has(status);
}

export function useAutomatedRunPolling({
  enabled,
  status,
  onPoll,
  watchGithubRerun,
}: {
  enabled: boolean;
  status: TestRunStatus;
  onPoll: () => Promise<void>;
  /** Keep polling after a native failed-job rerun until ingest updates (status may stay failed until callback). */
  watchGithubRerun?: boolean;
}) {
  useEffect(() => {
    const shouldPoll = enabled && (IN_FLIGHT_STATUSES.has(status) || !!watchGithubRerun);
    if (!shouldPoll) return;

    const timer = window.setInterval(() => {
      void onPoll();
    }, POLL_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [enabled, onPoll, status, watchGithubRerun]);
}
