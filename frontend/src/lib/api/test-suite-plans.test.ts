import { describe, it, expect, vi, beforeEach } from 'vitest';
import { testSuitePlansApi } from './test-suite-plans';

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

describe('testSuitePlansApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('listWorkflows calls GET /projects/:id/test-suites/:suiteId/workflows', () => {
    testSuitePlansApi.listWorkflows(1, 3);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/test-suites/3/workflows');
  });

  it('createWorkflow calls POST with name and workflowFile', () => {
    testSuitePlansApi.createWorkflow(1, 3, { name: 'Main Workflow', workflowFile: '.github/workflows/test.yml', isDefault: true });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/test-suites/3/workflows', { name: 'Main Workflow', workflowFile: '.github/workflows/test.yml', isDefault: true });
  });

  it('updateWorkflow calls PATCH /projects/:id/test-suites/:suiteId/workflows/:workflowId', () => {
    testSuitePlansApi.updateWorkflow(1, 3, 7, { isDefault: false });
    expect(mockApi.patch).toHaveBeenCalledWith('/projects/1/test-suites/3/workflows/7', { isDefault: false });
  });

  it('deleteWorkflow calls DELETE /projects/:id/test-suites/:suiteId/workflows/:workflowId', () => {
    testSuitePlansApi.deleteWorkflow(1, 3, 7);
    expect(mockApi.delete).toHaveBeenCalledWith('/projects/1/test-suites/3/workflows/7');
  });

});
