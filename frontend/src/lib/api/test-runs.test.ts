import { describe, it, expect, vi, beforeEach } from 'vitest';
import { testRunsApi } from './test-runs';

const { mockApi } = vi.hoisted(() => ({
  mockApi: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    upload: vi.fn(),
  },
}));

vi.mock('./client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./client')>();
  return {
    ...actual,
    api: mockApi,
    getAuthHeaders: vi.fn(),
    streamSSE: vi.fn(),
    setAccessToken: vi.fn(),
  };
});

describe('testRunsApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('list calls GET /projects/:id/test-runs with filters', () => {
    testRunsApi.list(1, { status: 'in_progress', limit: 20 });
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/test-runs?status=in_progress&limit=20');
  });

  it('list returns empty query string when no filters', () => {
    testRunsApi.list(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/test-runs');
  });

  it('listByTestCase calls GET /test-cases/:id/test-runs', () => {
    testRunsApi.listByTestCase(5);
    expect(mockApi.get).toHaveBeenCalledWith('/test-cases/5/test-runs');
  });

  it('get calls GET /test-runs/:id', () => {
    testRunsApi.get(10);
    expect(mockApi.get).toHaveBeenCalledWith('/test-runs/10');
  });

  it('create calls POST /projects/:id/test-runs', () => {
    testRunsApi.create(1, { name: 'Run 1', testCaseIds: [1, 2, 3] });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/test-runs', { name: 'Run 1', testCaseIds: [1, 2, 3] });
  });

  it('update calls PATCH /test-runs/:id', () => {
    testRunsApi.update(7, { name: 'Updated name' });
    expect(mockApi.patch).toHaveBeenCalledWith('/test-runs/7', { name: 'Updated name' });
  });

  it('remove calls DELETE /test-runs/:id', () => {
    testRunsApi.remove(3);
    expect(mockApi.delete).toHaveBeenCalledWith('/test-runs/3');
  });

  it('dispatchGithub calls POST /test-runs/:id/github/dispatch', () => {
    testRunsApi.dispatchGithub(8);
    expect(mockApi.post).toHaveBeenCalledWith('/test-runs/8/github/dispatch', {});
  });

  it('getGithubDispatchSchedule calls GET /test-runs/:id/github/schedule', () => {
    testRunsApi.getGithubDispatchSchedule(8);
    expect(mockApi.get).toHaveBeenCalledWith('/test-runs/8/github/schedule');
  });

  it('upsertGithubDispatchSchedule calls PUT /test-runs/:id/github/schedule', () => {
    const payload = {
      recurrence: { frequency: 'daily' as const, time: '09:00', timezone: 'UTC' },
      isEnabled: true,
    };
    testRunsApi.upsertGithubDispatchSchedule(8, payload);
    expect(mockApi.put).toHaveBeenCalledWith('/test-runs/8/github/schedule', payload);
  });

  it('syncSnapshots calls POST /test-runs/:id/sync-snapshots', () => {
    testRunsApi.syncSnapshots(9, 'all');
    expect(mockApi.post).toHaveBeenCalledWith('/test-runs/9/sync-snapshots', { mode: 'all' });
  });

  it('updateItem calls PATCH /runs/:runId/items/:id', () => {
    testRunsApi.updateItem(100, 200, { executionStatus: 'passed', notes: 'ok' });
    expect(mockApi.patch).toHaveBeenCalledWith('/runs/100/items/200', { executionStatus: 'passed', notes: 'ok' });
  });

  it('addItems calls POST /test-runs/:id/items', () => {
    testRunsApi.addItems(5, [1, 2, 3]);
    expect(mockApi.post).toHaveBeenCalledWith('/test-runs/5/items', { testCaseIds: [1, 2, 3] });
  });

  it('addAutomationAssignments calls POST /test-runs/:id/automation-configuration/assignments', () => {
    const body = { jobId: 'job-a', refs: [{ testCaseId: 5, rowIndexes: [1] }, { testCaseId: 6 }], expectedVersion: 3 };
    testRunsApi.addAutomationAssignments(5, body);
    expect(mockApi.post).toHaveBeenCalledWith('/test-runs/5/automation-configuration/assignments', body);
  });

  it('listCandidatesForTestCase calls GET /test-cases/:id/test-run-candidates', () => {
    testRunsApi.listCandidatesForTestCase(8);
    expect(mockApi.get).toHaveBeenCalledWith('/test-cases/8/test-run-candidates');
  });

  it('listCandidatesForTestCases calls POST /projects/:projectId/test-run-candidates', () => {
    testRunsApi.listCandidatesForTestCases(3, [5, 6]);
    expect(mockApi.post).toHaveBeenCalledWith('/projects/3/test-run-candidates', { testCaseIds: [5, 6] });
  });

  it('removeItem calls DELETE /test-run-items/:id', () => {
    testRunsApi.removeItem(11);
    expect(mockApi.delete).toHaveBeenCalledWith('/test-run-items/11');
  });

  it('uploadArtifact calls api.upload with FormData', async () => {
    const mockFile = new File(['hello'], 'test.txt');
    mockApi.upload.mockResolvedValueOnce({ data: { id: 1 } });
    await testRunsApi.uploadArtifact(20, mockFile, 3);
    expect(mockApi.upload).toHaveBeenCalledWith(
      '/test-run-items/20/artifacts',
      expect.any(FormData),
    );
    const formData = mockApi.upload.mock.calls[0][1] as FormData;
    expect(formData.get('file')).toBe(mockFile);
    expect(formData.get('stepIndex')).toBe('3');
  });

  it('uploadArtifact omits stepIndex when not provided', async () => {
    const mockFile = new File(['hello'], 'test.txt');
    mockApi.upload.mockResolvedValueOnce({ data: { id: 1 } });
    await testRunsApi.uploadArtifact(20, mockFile);
    const formData = mockApi.upload.mock.calls[0][1] as FormData;
    expect(formData.get('stepIndex')).toBeNull();
  });

  it('deleteArtifact calls DELETE /test-run-artifacts/:id', () => {
    testRunsApi.deleteArtifact(15);
    expect(mockApi.delete).toHaveBeenCalledWith('/test-run-artifacts/15');
  });

  it('postJiraComment calls POST /test-run-items/:id/jira-comment', () => {
    testRunsApi.postJiraComment(30, { ticketId: 'PROJ-1', commentBody: 'looks good' });
    expect(mockApi.post).toHaveBeenCalledWith('/test-run-items/30/jira-comment', { ticketId: 'PROJ-1', commentBody: 'looks good' });
  });
});
