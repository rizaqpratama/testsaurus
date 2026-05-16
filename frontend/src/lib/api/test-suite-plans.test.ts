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

  it('listBambooPlans calls GET /projects/:id/test-suites/:suiteId/bamboo-plans', () => {
    testSuitePlansApi.listBambooPlans(1, 3);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/test-suites/3/bamboo-plans');
  });

  it('createBambooPlan calls POST with name, planKey', () => {
    testSuitePlansApi.createBambooPlan(1, 3, { name: 'Plan A', planKey: 'PROJ-PLAN', planUrl: 'https://bamboo.example.com' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/test-suites/3/bamboo-plans', { name: 'Plan A', planKey: 'PROJ-PLAN', planUrl: 'https://bamboo.example.com' });
  });

  it('updateBambooPlan calls PATCH /projects/:id/test-suites/:suiteId/bamboo-plans/:planId', () => {
    testSuitePlansApi.updateBambooPlan(1, 3, 5, { isDefault: true });
    expect(mockApi.patch).toHaveBeenCalledWith('/projects/1/test-suites/3/bamboo-plans/5', { isDefault: true });
  });

  it('deleteBambooPlan calls DELETE /projects/:id/test-suites/:suiteId/bamboo-plans/:planId', () => {
    testSuitePlansApi.deleteBambooPlan(1, 3, 5);
    expect(mockApi.delete).toHaveBeenCalledWith('/projects/1/test-suites/3/bamboo-plans/5');
  });
});