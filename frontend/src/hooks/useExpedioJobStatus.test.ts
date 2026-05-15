import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useExpedioJobStatus } from './useExpedioJobStatus';

let mockESInstance: {
  onopen: (() => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: (() => void) | null;
  close: ReturnType<typeof vi.fn>;
  readyState: number;
};

const MockEventSource = vi.fn().mockImplementation(function () {
  mockESInstance = {
    onopen: null,
    onmessage: null,
    onerror: null,
    close: vi.fn(),
    readyState: EventSource.CONNECTING,
  };
  return mockESInstance;
});

vi.stubGlobal('EventSource', MockEventSource);

vi.mock('@/lib/api/expedio-runner', () => ({
  EXPEDIO_API_CONFIG: {
    BASE_URL: 'http://test.local',
    ENDPOINTS: {
      JOB_STATUS: (key: string) => `/status/${key}`,
    },
  },
}));

describe('useExpedioJobStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    if (vi.isFakeTimers()) {
      vi.useRealTimers();
    }
  });

  it('returns initial state when no bambooBuildKey', () => {
    const { result } = renderHook(() => useExpedioJobStatus());
    expect(result.current.phases).toEqual([]);
    expect(result.current.jobs).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isConnected).toBe(false);
    expect(result.current.error).toBeNull();
    expect(MockEventSource).not.toHaveBeenCalled();
  });

  it('creates EventSource when bambooBuildKey is provided', () => {
    renderHook(() => useExpedioJobStatus('BUILD-1'));
    expect(MockEventSource).toHaveBeenCalledWith('http://test.local/status/BUILD-1');
  });

  it('sets connected state on open', () => {
    const { result } = renderHook(() => useExpedioJobStatus('BUILD-1'));

    act(() => {
      mockESInstance.readyState = EventSource.OPEN;
      mockESInstance.onopen?.();
    });

    expect(result.current.isConnected).toBe(true);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('parses and transforms SSE data', () => {
    const { result } = renderHook(() => useExpedioJobStatus('BUILD-1'));

    const event = new MessageEvent('message', {
      data: JSON.stringify({
        phases: [
          {
            phase: 'Phase 1',
            queue: 'Queue A',
            Jobs: [
              { name: 'Job 1', status: 'SUCCESS', shortName: 'J1', start_time: '10:00', end_time: '10:05', executor: 'agent1' },
            ],
            status: 'running',
            agent_id: 'agent-1',
          },
        ],
      }),
    });

    act(() => {
      mockESInstance.onmessage?.(event);
    });

    expect(result.current.phases).toHaveLength(1);
    expect(result.current.phases[0].phaseName).toBe('Phase 1');
    expect(result.current.phases[0].queues).toHaveLength(1);
    expect(result.current.phases[0].queues[0].name).toBe('Queue A');
    expect(result.current.phases[0].queues[0].jobs[0].status).toBe('success');
    expect(result.current.phases[0].queues[0].agentId).toBe('agent-1');
  });

  it('computes jobs from phases', () => {
    const { result } = renderHook(() => useExpedioJobStatus('BUILD-1'));

    const event = new MessageEvent('message', {
      data: JSON.stringify({
        phases: [
          {
            phase: 'P1',
            queue: 'Q1',
            jobs: [{ name: 'J1', status: 'done', shortName: 'j1' }],
            status: 'ok',
          },
          {
            phase: 'P1',
            queue: 'Q2',
            jobs: [{ name: 'J2', status: 'done', shortName: 'j2' }],
            status: 'ok',
          },
        ],
      }),
    });

    act(() => {
      mockESInstance.onmessage?.(event);
    });

    expect(result.current.jobs).toHaveLength(2);
    expect(result.current.jobs[0].phaseName).toBe('P1');
    expect(result.current.jobs[0].queueName).toBe('Q1');
    expect(result.current.jobs[1].queueName).toBe('Q2');
  });

  it('handles lowercase jobs field', () => {
    const { result } = renderHook(() => useExpedioJobStatus('BUILD-1'));

    const event = new MessageEvent('message', {
      data: JSON.stringify({
        phases: [
          {
            phase: 'P1',
            queue: 'Q1',
            jobs: [{ name: 'J1', status: 'pass', shortName: 'j1' }],
          },
        ],
      }),
    });

    act(() => {
      mockESInstance.onmessage?.(event);
    });

    expect(result.current.phases[0].queues[0].jobs).toHaveLength(1);
  });

  it('handles nested phases array', () => {
    const { result } = renderHook(() => useExpedioJobStatus('BUILD-1'));

    const event = new MessageEvent('message', {
      data: JSON.stringify({
        phases: [
          [
            {
              phase: 'P1',
              queue: 'Q1',
              Jobs: [{ name: 'J1', status: 'OK', shortName: 'j1' }],
            },
          ],
        ],
      }),
    });

    act(() => {
      mockESInstance.onmessage?.(event);
    });

    expect(result.current.phases).toHaveLength(1);
  });

  it('sorts phases numerically when names start with number', () => {
    const { result } = renderHook(() => useExpedioJobStatus('BUILD-1'));

    const event = new MessageEvent('message', {
      data: JSON.stringify({
        phases: [
          { phase: 'P2', queue: 'Q', Jobs: [], status: '' },
          { phase: 'P1', queue: 'Q', Jobs: [], status: '' },
          { phase: 'P10', queue: 'Q', Jobs: [], status: '' },
        ],
      }),
    });

    act(() => {
      mockESInstance.onmessage?.(event);
    });

    expect(result.current.phases[0].phaseName).toBe('P1');
    expect(result.current.phases[1].phaseName).toBe('P2');
    expect(result.current.phases[2].phaseName).toBe('P10');
  });

  it('sets error on JSON parse failure', () => {
    const { result } = renderHook(() => useExpedioJobStatus('BUILD-1'));

    act(() => {
      mockESInstance.onmessage?.(new MessageEvent('message', { data: 'not json' }));
    });

    expect(result.current.error).toBe('Error processing data from server.');
    expect(result.current.isConnected).toBe(false);
  });

  it('handles error and reconnects', () => {
    renderHook(() => useExpedioJobStatus('BUILD-1'));

    act(() => {
      mockESInstance.readyState = EventSource.CONNECTING;
      mockESInstance.onerror?.();
    });

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(MockEventSource).toHaveBeenCalledTimes(2);
  });

  it('stops reconnecting after max attempts', () => {
    const { result } = renderHook(() => useExpedioJobStatus('BUILD-1'));

    for (let i = 0; i < 6; i++) {
      act(() => {
        mockESInstance.readyState = EventSource.CONNECTING;
        mockESInstance.onerror?.();
      });
      act(() => {
        vi.advanceTimersByTime(5000);
      });
    }

    expect(result.current.error).toBe('Reconnection failed');
  });

  it('closes EventSource on unmount', () => {
    const { unmount } = renderHook(() => useExpedioJobStatus('BUILD-1'));
    unmount();
    expect(mockESInstance.close).toHaveBeenCalled();
  });

  it('handles missing phases in data', () => {
    const { result } = renderHook(() => useExpedioJobStatus('BUILD-1'));

    act(() => {
      mockESInstance.onmessage?.(new MessageEvent('message', {
        data: JSON.stringify({ other: 'data' }),
      }));
    });

    expect(result.current.phases).toEqual([]);
  });

  it('defaults missing job fields', () => {
    const { result } = renderHook(() => useExpedioJobStatus('BUILD-1'));

    const event = new MessageEvent('message', {
      data: JSON.stringify({
        phases: [
          {
            phase: 'P1',
            queue: 'Q1',
            Jobs: [{}],
            status: undefined,
            agentId: undefined,
          },
        ],
      }),
    });

    act(() => {
      mockESInstance.onmessage?.(event);
    });

    const job = result.current.phases[0].queues[0].jobs[0];
    expect(job.name).toBe('');
    expect(job.status).toBe('');
    expect(job.shortName).toBe('');
    expect(job.start_time).toBeNull();
    expect(job.end_time).toBeNull();
    expect(job.executor).toBeNull();
  });
});
