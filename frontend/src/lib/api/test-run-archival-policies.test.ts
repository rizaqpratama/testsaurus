import { beforeEach, describe, expect, it, vi } from 'vitest';
import { testRunArchivalPoliciesApi } from './test-run-archival-policies';

const { mockApi } = vi.hoisted(() => ({
  mockApi: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('./client', () => ({
  api: mockApi,
  getAuthHeaders: vi.fn(),
  streamSSE: vi.fn(),
  setAccessToken: vi.fn(),
  buildQueryString: vi.fn(),
}));

describe('testRunArchivalPoliciesApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists project archival policies', () => {
    testRunArchivalPoliciesApi.list(12);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/12/test-run-archival-policies');
  });

  it('creates project archival policies', () => {
    testRunArchivalPoliciesApi.create(12, { name: 'Archive old runs' } as never);
    expect(mockApi.post).toHaveBeenCalledWith('/projects/12/test-run-archival-policies', { name: 'Archive old runs' });
  });

  it('updates project archival policies', () => {
    testRunArchivalPoliciesApi.update(12, 'policy-1', { isEnabled: false } as never);
    expect(mockApi.patch).toHaveBeenCalledWith('/projects/12/test-run-archival-policies/policy-1', { isEnabled: false });
  });

  it('deletes project archival policies', () => {
    testRunArchivalPoliciesApi.remove(12, 'policy-1');
    expect(mockApi.delete).toHaveBeenCalledWith('/projects/12/test-run-archival-policies/policy-1');
  });

  it('triggers project archival policies', () => {
    testRunArchivalPoliciesApi.trigger(12, 'policy-1');
    expect(mockApi.post).toHaveBeenCalledWith('/projects/12/test-run-archival-policies/policy-1/trigger', {});
  });

  it('loads project archival policy executions', () => {
    testRunArchivalPoliciesApi.executions(12, 'policy-1');
    expect(mockApi.get).toHaveBeenCalledWith('/projects/12/test-run-archival-policies/policy-1/executions');
  });
});
