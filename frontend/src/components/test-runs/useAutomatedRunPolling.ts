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
}: {
  enabled: boolean;
  status: TestRunStatus;
  isCurrentSelected: boolean;
  onPoll: () => Promise<void>;
}) {
  useEffect(() => {
    if (!enabled || !isAutomatedRunInFlight(status, isCurrentSelected)) return;

    const timer = window.setInterval(() => {
      void onPoll();
    }, POLL_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [enabled, isCurrentSelected, onPoll, status]);
}
