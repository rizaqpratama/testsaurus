import { describe, it, expect, vi, beforeEach } from 'vitest';
import { workflowsApi } from './workflows';

const { mockApi } = vi.hoisted(() => {
  return {
    mockApi: {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    },
  };
});

vi.mock('./client', () => ({
  api: mockApi,
  getAuthHeaders: vi.fn(),
  streamSSE: vi.fn(),
  setAccessToken: vi.fn(),
  buildQueryString: vi.fn(),
}));

describe('workflowsApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('run posts to /workflows/run', () => {
    workflowsApi.run({
      workflowType: 'test_case_generation',
      entrypoint: 'page:ai_generate',
      projectId: 7,
      input: { acText: 'Given user logs in' },
    });

    expect(mockApi.post).toHaveBeenCalledWith('/workflows/run', {
      workflowType: 'test_case_generation',
      entrypoint: 'page:ai_generate',
      projectId: 7,
      input: { acText: 'Given user logs in' },
    });
  });
});
