'use client';

import { useEffect } from 'react';
import type { TestRunStatus } from '@/types';

const IN_FLIGHT_STATUSES = new Set<TestRunStatus>(['pending', 'running', 'ingesting']);
const POLL_INTERVAL_MS = 10_000;

export function isAutomatedRunInFlight(status: TestRunStatus, isCurrentSelected: boolean): boolean {
  return isCurrentSelected && IN_FLIGHT_STATUSES.has(status);
}

export function useAutomatedRunPolling({
  enabled,
  status,
  isCurrentSelected,
  onPoll,
  watchGithubRerun,
}: {
  enabled: boolean;
  status: TestRunStatus;
  isCurrentSelected: boolean;
  onPoll: () => Promise<void>;
  /** Keep polling after a native failed-job rerun until ingest updates (status may stay failed until callback). */
  watchGithubRerun?: boolean;
}) {
  useEffect(() => {
    const shouldPoll =
      enabled
      && isCurrentSelected
      && (isAutomatedRunInFlight(status, true) || watchGithubRerun);
    if (!shouldPoll) return;

    const timer = window.setInterval(() => {
      void onPoll();
    }, POLL_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [enabled, isCurrentSelected, onPoll, status, watchGithubRerun]);
}
