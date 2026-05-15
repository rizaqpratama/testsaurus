import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSessionManagement } from './useSessionManagement';

const mockListSessions = vi.fn();
const mockDeleteSession = vi.fn();

vi.mock('@/lib/api/ai-chat', () => ({
  aiChatApi: {
    listSessions: (...args: any[]) => mockListSessions(...args),
    deleteSession: (...args: any[]) => mockDeleteSession(...args),
  },
}));

describe('useSessionManagement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListSessions.mockResolvedValue({ data: [] });
    mockDeleteSession.mockResolvedValue({});
  });

  it('initializes with empty sessions and no active session', () => {
    const { result } = renderHook(() => useSessionManagement(1));
    expect(result.current.sessions).toEqual([]);
    expect(result.current.activeSession).toBeNull();
    expect(result.current.sessionsLoading).toBe(false);
    expect(result.current.deletingId).toBeNull();
    expect(result.current.newChatSessionPending).toBe(false);
  });

  it('does not load sessions when projectId is null', async () => {
    const { result } = renderHook(() => useSessionManagement(null));
    await act(async () => result.current.loadSessions());
    expect(mockListSessions).not.toHaveBeenCalled();
  });

  it('loads sessions when projectId is provided', async () => {
    const sessions = [{ id: 1, projectId: 1, title: 'Test', selectedModelCardId: null, createdAt: '', updatedAt: '' }];
    mockListSessions.mockResolvedValue({ data: sessions });
    const { result } = renderHook(() => useSessionManagement(1));
    await act(async () => result.current.loadSessions());
    expect(mockListSessions).toHaveBeenCalledWith(1);
    expect(result.current.sessions).toEqual(sessions);
    expect(result.current.sessionsLoading).toBe(false);
  });

  it('sets loading while fetching sessions', async () => {
    let resolve: any;
    mockListSessions.mockReturnValue(new Promise((r) => { resolve = r; }));
    const { result } = renderHook(() => useSessionManagement(1));
    act(() => { result.current.loadSessions(); });
    expect(result.current.sessionsLoading).toBe(true);
    await act(async () => resolve({ data: [] }));
    expect(result.current.sessionsLoading).toBe(false);
  });

  it('handles delete session', async () => {
    mockListSessions.mockResolvedValue({
      data: [{ id: 1, projectId: 1, title: 'Test', selectedModelCardId: null, createdAt: '', updatedAt: '' }],
    });
    const { result } = renderHook(() => useSessionManagement(1));
    await act(async () => result.current.loadSessions());

    const event = { stopPropagation: vi.fn() } as any;
    await act(async () => result.current.handleDelete(1, event));

    expect(event.stopPropagation).toHaveBeenCalled();
    expect(mockDeleteSession).toHaveBeenCalledWith(1);
    expect(result.current.sessions).toEqual([]);
    expect(result.current.deletingId).toBeNull();
  });

  it('sets deletingId during delete', async () => {
    let resolve: any;
    mockDeleteSession.mockReturnValue(new Promise((r) => { resolve = r; }));
    const { result } = renderHook(() => useSessionManagement(1));

    const event = { stopPropagation: vi.fn() } as any;
    act(() => { result.current.handleDelete(1, event); });
    expect(result.current.deletingId).toBe(1);

    await act(async () => resolve());
    expect(result.current.deletingId).toBeNull();
  });
});
