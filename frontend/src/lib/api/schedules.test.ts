import { describe, it, expect, vi, beforeEach } from 'vitest';
import { schedulesApi } from './schedules';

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

describe('schedulesApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Global admin
  it('list calls GET /schedules', () => {
    schedulesApi.list();
    expect(mockApi.get).toHaveBeenCalledWith('/schedules');
  });

  it('create calls POST /schedules', () => {
    schedulesApi.create({ name: 'My Schedule', jobType: 'test-run', cronExpression: '0 0 * * *' });
    expect(mockApi.post).toHaveBeenCalledWith('/schedules', { name: 'My Schedule', jobType: 'test-run', cronExpression: '0 0 * * *' });
  });

  it('update calls PATCH /schedules/:id', () => {
    schedulesApi.update('s1', { name: 'Updated' });
    expect(mockApi.patch).toHaveBeenCalledWith('/schedules/s1', { name: 'Updated' });
  });

  it('remove calls DELETE /schedules/:id', () => {
    schedulesApi.remove('s2');
    expect(mockApi.delete).toHaveBeenCalledWith('/schedules/s2');
  });

  it('trigger calls POST /schedules/:id/trigger', () => {
    schedulesApi.trigger('s1');
    expect(mockApi.post).toHaveBeenCalledWith('/schedules/s1/trigger', {});
  });

  it('executions calls GET /schedules/:id/executions', () => {
    schedulesApi.executions('s1');
    expect(mockApi.get).toHaveBeenCalledWith('/schedules/s1/executions');
  });

  // Project-scoped
  it('listProject calls GET /projects/:id/schedules', () => {
    schedulesApi.listProject(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/schedules');
  });

  it('createProject calls POST /projects/:id/schedules', () => {
    schedulesApi.createProject(1, { name: 'Project Schedule', jobType: 'bamboo-sync', cronExpression: '0 0 * * *' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/schedules', { name: 'Project Schedule', jobType: 'bamboo-sync', cronExpression: '0 0 * * *' });
  });

  it('updateProject calls PATCH /projects/:id/schedules/:id', () => {
    schedulesApi.updateProject(1, 's1', { isEnabled: false });
    expect(mockApi.patch).toHaveBeenCalledWith('/projects/1/schedules/s1', { isEnabled: false });
  });

  it('removeProject calls DELETE /projects/:id/schedules/:id', () => {
    schedulesApi.removeProject(1, 's2');
    expect(mockApi.delete).toHaveBeenCalledWith('/projects/1/schedules/s2');
  });

  it('triggerProject calls POST /projects/:id/schedules/:id/trigger', () => {
    schedulesApi.triggerProject(1, 's1');
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/schedules/s1/trigger', {});
  });

  it('executionsProject calls GET /projects/:id/schedules/:id/executions', () => {
    schedulesApi.executionsProject(1, 's1');
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/schedules/s1/executions');
  });
});