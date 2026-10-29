'use client';

import { useEffect, useRef } from 'react';
import { isActiveGithubBuildStatus } from '@testsaurus/shared';
import type { TestRunStatus } from '@/types';

const POLL_INTERVAL_MS = 30_000;
const STOPPING_POLL_INTERVAL_MS = 3_000;

export function isAutomatedRunInFlight(status: TestRunStatus, isCurrentSelected: boolean): boolean {
  return isCurrentSelected && isActiveGithubBuildStatus(status);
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
  const onPollRef = useRef(onPoll);
  onPollRef.current = onPoll;

  useEffect(() => {
    const shouldPoll = enabled && (isActiveGithubBuildStatus(status) || !!watchGithubRerun);
    if (!shouldPoll) return;

    const tick = () => { void onPollRef.current(); };
    const timer = window.setInterval(tick, status === 'stopping' ? STOPPING_POLL_INTERVAL_MS : POLL_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, status, watchGithubRerun]);
}
