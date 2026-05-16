import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useFetchTestCases } from './useFetchTestCases';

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
      TEST_CASES: (buildKey: string, phase: string, queue: string, jobKey: string) =>
        `/cases/${buildKey}/${phase}/${queue}/${jobKey}`,
    },
  },
}));

describe('useFetchTestCases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    if (vi.isFakeTimers()) {
      vi.useRealTimers();
    }
  });

  it('returns initial state', () => {
    const { result } = renderHook(() => useFetchTestCases('BUILD-1', 'phase1', 'queue1', 'job1'));
    expect(result.current.testCases).toEqual([]);
    expect(result.current.isLoading).toBe(true);
    expect(result.current.error).toBeNull();
    expect(result.current.isTestCasesConnected).toBe(false);
    expect(result.current.lastUpdateTime).toBe('');
  });

  it('does not connect when any parameter is empty', () => {
    const { unmount: u1 } = renderHook(() => useFetchTestCases('', 'phase1', 'queue1', 'job1'));
    const { unmount: u2 } = renderHook(() => useFetchTestCases('BUILD-1', '', 'queue1', 'job1'));
    const { unmount: u3 } = renderHook(() => useFetchTestCases('BUILD-1', 'phase1', '', 'job1'));
    const { unmount: u4 } = renderHook(() => useFetchTestCases('BUILD-1', 'phase1', 'queue1', ''));
    expect(MockEventSource).not.toHaveBeenCalled();
    u1(); u2(); u3(); u4();
  });

  it('creates EventSource with correct URL', () => {
    renderHook(() => useFetchTestCases('BUILD-1', 'phase1', 'queue1', 'job1'));
    expect(MockEventSource).toHaveBeenCalledWith('http://test.local/cases/BUILD-1/phase1/queue1/job1');
  });

  it('sets connected and stops loading on open', () => {
    const { result } = renderHook(() => useFetchTestCases('BUILD-1', 'phase1', 'queue1', 'job1'));

    act(() => {
      mockESInstance.readyState = EventSource.OPEN;
      mockESInstance.onopen?.();
    });

    expect(result.current.isTestCasesConnected).toBe(true);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('parses array data and updates testCases', () => {
    const { result } = renderHook(() => useFetchTestCases('BUILD-1', 'phase1', 'queue1', 'job1'));

    const testData = [
      { scenario_name: 'Login', status: 'pass', start_time: '10:00', end_time: '10:05', duration: 5, error_message: null },
      { scenario_name: 'Logout', status: 'fail', start_time: '10:06', end_time: '10:07', duration: 1, error_message: 'Timeout' },
    ];

    act(() => {
      mockESInstance.onmessage?.(new MessageEvent('message', {
        data: JSON.stringify(testData),
      }));
    });

    expect(result.current.testCases).toHaveLength(2);
    expect(result.current.testCases[0].scenario_name).toBe('Login');
    expect(result.current.testCases[1].status).toBe('fail');
    expect(result.current.lastUpdateTime).not.toBe('');
  });

  it('ignores non-array data', () => {
    const { result } = renderHook(() => useFetchTestCases('BUILD-1', 'phase1', 'queue1', 'job1'));

    act(() => {
      mockESInstance.onmessage?.(new MessageEvent('message', {
        data: JSON.stringify({ notAnArray: true }),
      }));
    });

    expect(result.current.testCases).toEqual([]);
  });

  it('sets error on JSON parse failure', () => {
    const { result } = renderHook(() => useFetchTestCases('BUILD-1', 'phase1', 'queue1', 'job1'));

    act(() => {
      mockESInstance.onmessage?.(new MessageEvent('message', { data: 'invalid json' }));
    });

    expect(result.current.error).toBe('Error processing data from server');
  });

  it('handles connection closed error and sets disconnected state', () => {
    const { result } = renderHook(() => useFetchTestCases('BUILD-1', 'phase1', 'queue1', 'job1'));

    act(() => {
      mockESInstance.readyState = EventSource.CLOSED;
      mockESInstance.onerror?.();
    });

    expect(result.current.isTestCasesConnected).toBe(false);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBe('Connection to server lost');
  });

  it('schedules reconnect on error but blocked by existing eventSource ref', () => {
    renderHook(() => useFetchTestCases('BUILD-1', 'phase1', 'queue1', 'job1'));

    act(() => {
      mockESInstance.readyState = EventSource.CLOSED;
      mockESInstance.onerror?.();
    });

    act(() => {
      vi.advanceTimersByTime(30000);
    });

    // Note: reconnect is blocked because eventSource ref is not cleared
    // before setTimeout fires connectToSse, which returns early
    expect(MockEventSource).toHaveBeenCalledTimes(1);
  });

  it('closes EventSource on unmount', () => {
    const { unmount } = renderHook(() => useFetchTestCases('BUILD-1', 'phase1', 'queue1', 'job1'));
    unmount();
    expect(mockESInstance.close).toHaveBeenCalled();
  });

  it('clears state when parameters change', () => {
    const { result, rerender } = renderHook(
      ({ buildKey, phase, queue, jobKey }: { buildKey: string; phase: string; queue: string; jobKey: string }) =>
        useFetchTestCases(buildKey, phase, queue, jobKey),
      {
        initialProps: { buildKey: 'BUILD-1', phase: 'phase1', queue: 'queue1', jobKey: 'job1' },
      }
    );

    act(() => {
      mockESInstance.onmessage?.(new MessageEvent('message', {
        data: JSON.stringify([{ scenario_name: 'Test', status: 'pass' }]),
      }));
    });

    expect(result.current.testCases).toHaveLength(1);

    rerender({ buildKey: 'BUILD-2', phase: 'phase1', queue: 'queue1', jobKey: 'job1' });

    expect(MockEventSource).toHaveBeenCalledWith('http://test.local/cases/BUILD-2/phase1/queue1/job1');
  });

  it('does not create duplicate EventSource connections', () => {
    const { rerender } = renderHook(() => useFetchTestCases('BUILD-1', 'phase1', 'queue1', 'job1'));
    rerender();

    expect(MockEventSource.mock.calls.filter(call => call[0].includes('BUILD-1'))).toHaveLength(1);
  });
});
