'use client';

import { useEffect, useState } from 'react';
import { EXPEDIO_API_CONFIG } from '@/lib/api/expedio-runner';

export interface StreamTestCase {
  scenario_name: string;
  status: string;
  start_time: string;
  end_time: string;
  duration: number;
  error_message: string | null;
}

const MAX_RECONNECT_ATTEMPTS = 5;
const RECONNECT_DELAY = 30000;

export function useFetchTestCases(buildKey: string, phase: string, queue: string, jobKey: string) {
  const [testCases, setTestCases] = useState<StreamTestCase[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [lastUpdateTime, setLastUpdateTime] = useState('');

  useEffect(() => {
    if (!buildKey || !phase || !queue || !jobKey) return;

    let eventSource: EventSource | null = null;
    let isConnecting = false;
    let reconnectAttempts = 0;

    const connectToSse = () => {
      if (eventSource || isConnecting) return;

      try {
        isConnecting = true;
        setIsLoading(true);
        setError(null);

        const url = `${EXPEDIO_API_CONFIG.BASE_URL}${EXPEDIO_API_CONFIG.ENDPOINTS.TEST_CASES(buildKey, phase, queue, jobKey)}`;
        eventSource = new EventSource(url);

        eventSource.onopen = () => {
          setIsConnected(true);
          setIsLoading(false);
          setError(null);
          isConnecting = false;
          reconnectAttempts = 0;
        };

        eventSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (Array.isArray(data)) {
              setTestCases(data as StreamTestCase[]);
              setLastUpdateTime(new Date().toLocaleTimeString());
            }
          } catch {
            setError('Error processing data from server');
          }
        };

        eventSource.onerror = () => {
          if (eventSource?.readyState === EventSource.CLOSED) {
            setIsConnected(false);
            setIsLoading(false);
            setError('Connection to server lost');
            isConnecting = false;

            if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
              reconnectAttempts += 1;
              setTimeout(connectToSse, RECONNECT_DELAY);
            } else if (eventSource) {
              eventSource.close();
              eventSource = null;
            }
          }
        };
      } catch {
        setIsLoading(false);
        setIsConnected(false);
        setError('Failed to initialize SSE connection');
        isConnecting = false;
      }
    };

    connectToSse();

    return () => {
      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }
      isConnecting = false;
      setIsConnected(false);
    };
  }, [buildKey, phase, queue, jobKey]);

  return {
    testCases,
    isLoading,
    error,
    isTestCasesConnected: isConnected,
    lastUpdateTime,
  };
}
