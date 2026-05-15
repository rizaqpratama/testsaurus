import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useModelCatalog } from './useModelCatalog';

const mockGetCatalog = vi.fn();
const mockPatchSession = vi.fn();

vi.mock('@/lib/api/llm-model-cards', () => ({
  llmModelCardsApi: {
    getCatalog: (...args: any[]) => mockGetCatalog(...args),
  },
}));

vi.mock('@/lib/api/ai-chat', () => ({
  aiChatApi: {
    patchSession: (...args: any[]) => mockPatchSession(...args),
  },
}));

describe('useModelCatalog', () => {
  let setActiveSession: any;
  let setSessions: any;

  beforeEach(() => {
    vi.clearAllMocks();
    setActiveSession = vi.fn();
    setSessions = vi.fn();
    mockGetCatalog.mockResolvedValue({
      data: { defaultSystemModelCardId: null, cards: [] },
    });
    mockPatchSession.mockResolvedValue({
      data: { id: 1, projectId: 1, title: 'Test', selectedModelCardId: 5, createdAt: '', updatedAt: '' },
    });
  });

  const setup = (overrides = {}) => renderHook(() => useModelCatalog({
    open: true,
    view: 'chat',
    activeSession: null,
    setActiveSession,
    setSessions,
    ...overrides,
  }));

  it('fetches catalog when open and view is chat', async () => {
    setup();
    await waitFor(() => expect(mockGetCatalog).toHaveBeenCalled());
  });

  it('does not fetch catalog when closed', async () => {
    setup({ open: false });
    await new Promise((r) => setTimeout(r, 50));
    expect(mockGetCatalog).not.toHaveBeenCalled();
  });

  it('does not fetch catalog when view is list', async () => {
    setup({ view: 'list' });
    await new Promise((r) => setTimeout(r, 50));
    expect(mockGetCatalog).not.toHaveBeenCalled();
  });

  it('handles catalog fetch error', async () => {
    mockGetCatalog.mockRejectedValue(new Error('fail'));
    const { result } = setup();
    await waitFor(() => expect(result.current.modelCatalog).toBeNull());
  });

  it('changes session model', async () => {
    const { result } = setup({
      activeSession: { id: 1, projectId: 1, title: 'Test', selectedModelCardId: null, createdAt: '', updatedAt: '' },
    });

    await act(async () => result.current.handleSessionModelChange('5'));

    expect(mockPatchSession).toHaveBeenCalledWith(1, { selectedModelCardId: 5 });
    expect(setActiveSession).toHaveBeenCalled();
    expect(setSessions).toHaveBeenCalled();
  });

  it('sets model to null when value is empty string', async () => {
    const { result } = setup({
      activeSession: { id: 1, projectId: 1, title: 'Test', selectedModelCardId: 5, createdAt: '', updatedAt: '' },
    });

    await act(async () => result.current.handleSessionModelChange(''));

    expect(mockPatchSession).toHaveBeenCalledWith(1, { selectedModelCardId: null });
  });

  it('does not change model when no active session', async () => {
    const { result } = setup();

    await act(async () => result.current.handleSessionModelChange('5'));

    expect(mockPatchSession).not.toHaveBeenCalled();
  });

  it('sets busy state during model change', async () => {
    let resolve: any;
    mockPatchSession.mockReturnValue(new Promise((r) => { resolve = r; }));

    const { result } = setup({
      activeSession: { id: 1, projectId: 1, title: 'Test', selectedModelCardId: null, createdAt: '', updatedAt: '' },
    });

    act(() => { result.current.handleSessionModelChange('5'); });
    expect(result.current.modelSelectBusy).toBe(true);

    await act(async () => resolve({ data: { id: 1 } }));
    expect(result.current.modelSelectBusy).toBe(false);
  });
});
