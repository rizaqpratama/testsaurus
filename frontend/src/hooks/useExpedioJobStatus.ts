'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { EXPEDIO_API_CONFIG, FormattedPhase, FormattedQueue, FormattedJob } from '@/lib/api/expedio-runner';

const MAX_RECONNECT_ATTEMPTS = 5;
const RECONNECT_DELAY = 5000;

export interface JobItems {
  phaseName: string;
  queueName: string;
  job: FormattedJob;
}

export function useExpedioJobStatus(bambooBuildKey?: string) {
  const eventSourceRef = useRef<EventSource | null>(null);
  const isConnectingRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [phases, setPhases] = useState<FormattedPhase[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setStates = useCallback((connected: boolean, loading: boolean, err: string | null) => {
    setIsConnected(connected);
    setIsLoading(loading);
    setError(err);
  }, []);

  const transformSseData = useCallback((rawData: unknown): FormattedPhase[] => {
    const data = rawData as {
      phases?: unknown;
    };
    if (!data?.phases) return [];

    const flattenPhaseItems = (input: unknown): Array<{
      phase?: string;
      queue?: string;
      Jobs?: unknown[];
      jobs?: unknown[];
      status?: string;
      agent_id?: string;
      agentId?: string;
    }> => {
      if (!Array.isArray(input)) return [];

      const out: Array<{
        phase?: string;
        queue?: string;
        Jobs?: unknown[];
        jobs?: unknown[];
        status?: string;
        agent_id?: string;
        agentId?: string;
      }> = [];

      const walk = (node: unknown) => {
        if (Array.isArray(node)) {
          node.forEach(walk);
          return;
        }
        if (node && typeof node === 'object') {
          out.push(node as {
            phase?: string;
            queue?: string;
            Jobs?: unknown[];
            jobs?: unknown[];
            status?: string;
            agent_id?: string;
            agentId?: string;
          });
        }
      };

      walk(input);
      return out;
    };

    const phaseItems = flattenPhaseItems(data.phases);
    if (phaseItems.length === 0) return [];

    const phaseMap = new Map<string, FormattedQueue[]>();

    phaseItems.forEach((item) => {
      const queueJobs = item.Jobs ?? item.jobs ?? [];
      const queue: FormattedQueue = {
        name: item.queue ?? '',
        jobs: queueJobs.map((job: unknown) => {
          const j = job as {
            name?: string;
            status?: string;
            shortName?: string;
            start_time?: string | null;
            end_time?: string | null;
            executor?: string | null;
          };
          return {
            name: j.name ?? '',
            status: (j.status ?? '').toLowerCase(),
            shortName: j.shortName ?? '',
            start_time: j.start_time ?? null,
            end_time: j.end_time ?? null,
            executor: j.executor ?? null,
          };
        }),
        status: (item.status ?? '').toLowerCase(),
        agentId: item.agent_id ?? item.agentId ?? null,
      };

      const phaseName = item.phase ?? 'Unknown';
      if (!phaseMap.has(phaseName)) {
        phaseMap.set(phaseName, []);
      }
      phaseMap.get(phaseName)!.push(queue);
    });

    const formatted: FormattedPhase[] = Array.from(phaseMap.entries()).map(([phaseName, queues]) => ({
      phaseName,
      queues,
    }));

    formatted.sort((a, b) => {
      const numA = parseInt(a.phaseName.substring(1), 10);
      const numB = parseInt(b.phaseName.substring(1), 10);
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
      return a.phaseName.localeCompare(b.phaseName);
    });

    return formatted;
  }, []);

  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    isConnectingRef.current = false;
  }, []);

  const connectToSSE = useCallback(() => {
    if (!bambooBuildKey) return;
    if (eventSourceRef.current) return;

    try {
      isConnectingRef.current = true;
      setStates(false, true, null);

      const url = `${EXPEDIO_API_CONFIG.BASE_URL}${EXPEDIO_API_CONFIG.ENDPOINTS.JOB_STATUS(bambooBuildKey)}`;
      const es = new EventSource(url);
      eventSourceRef.current = es;

      es.onopen = () => {
        setStates(true, false, null);
        isConnectingRef.current = false;
        reconnectAttemptsRef.current = 0;
      };

      es.onmessage = (event) => {
        try {
          const parsedData = JSON.parse(event.data);
          const formattedData = transformSseData(parsedData);
          setPhases(formattedData);
        } catch {
          setStates(false, false, 'Error processing data from server.');
        }
      };

      es.onerror = () => {
        if (es.readyState === EventSource.CONNECTING || es.readyState === EventSource.OPEN) {
          setStates(false, false, 'Connection lost');
        }
        isConnectingRef.current = false;

        if (reconnectAttemptsRef.current < MAX_RECONNECT_ATTEMPTS) {
          reconnectAttemptsRef.current++;
          reconnectTimeoutRef.current = setTimeout(() => {
            disconnect();
            connectToSSE();
          }, RECONNECT_DELAY);
        } else {
          setStates(false, false, 'Reconnection failed');
        }
      };
    } catch {
      setStates(false, false, 'Failed to initialize SSE connection.');
      isConnectingRef.current = false;
    }
  }, [bambooBuildKey, setStates, transformSseData, disconnect]);

  useEffect(() => {
    if (!bambooBuildKey) return;
    connectToSSE();

    return () => {
      disconnect();
      setStates(false, false, null);
      reconnectAttemptsRef.current = 0;
    };
  }, [bambooBuildKey, connectToSSE, disconnect, setStates]);

  const jobs: JobItems[] = phases.flatMap((phase) =>
    phase.queues.flatMap((queue) =>
      queue.jobs.map((job) => ({
        phaseName: phase.phaseName,
        queueName: queue.name,
        job,
      }))
    )
  );

  return { phases, jobs, isLoading, isConnected, error };
}
