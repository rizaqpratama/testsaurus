import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cucumberImportApi } from './cucumber-import';

const { mockApi } = vi.hoisted(() => ({
  mockApi: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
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

describe('cucumberImportApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('listFolders calls GET /cucumber-import/projects/:cucumberProjectId/folders', () => {
    cucumberImportApi.listFolders(1, 'cuc-proj-1');
    expect(mockApi.get).toHaveBeenCalledWith('/cucumber-import/projects/cuc-proj-1/folders?testsaurusProjectId=1');
  });

  it('listFolders passes parentFolderId when provided', () => {
    cucumberImportApi.listFolders(1, 'cuc-proj-1', 'parent-123');
    expect(mockApi.get).toHaveBeenCalledWith('/cucumber-import/projects/cuc-proj-1/folders?testsaurusProjectId=1&parentFolderId=parent-123');
  });

  it('listScenarios calls GET with all options', () => {
    cucumberImportApi.listScenarios(1, 'cuc-proj-1', { folderId: 'f1', page: 2, perPage: 20, search: 'login' });
    expect(mockApi.get).toHaveBeenCalledWith('/cucumber-import/projects/cuc-proj-1/scenarios?testsaurusProjectId=1&folderId=f1&page=2&perPage=20&search=login');
  });

  it('listScenarios omits undefined options', () => {
    cucumberImportApi.listScenarios(1, 'cuc-proj-1', { search: 'test' });
    const called = mockApi.get.mock.calls[0][0];
    expect(called).toContain('testsaurusProjectId=1');
    expect(called).toContain('search=test');
    expect(called).not.toContain('folderId');
    expect(called).not.toContain('page');
  });

  it('importScenarios calls POST /projects/:id/cucumber-import', () => {
    cucumberImportApi.importScenarios(1, { cucumberProjectId: 'cp1', importMode: 'selected-scenarios', testSuiteId: 5, scenarios: [] });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/cucumber-import', {
      cucumberProjectId: 'cp1',
      importMode: 'selected-scenarios',
      testSuiteId: 5,
      scenarios: [],
    });
  });

  it('createSkip calls POST /projects/:id/cucumber-import/skips', () => {
    cucumberImportApi.createSkip(1, { cucumberProjectId: 'cp1', entityType: 'scenario', entityId: 's1', reason: 'no test' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/cucumber-import/skips', {
      cucumberProjectId: 'cp1',
      entityType: 'scenario',
      entityId: 's1',
      reason: 'no test',
    });
  });

  it('removeSkip calls DELETE with exact path and query', () => {
    cucumberImportApi.removeSkip(1, { cucumberProjectId: 'cp1', entityType: 'folder', entityId: '123' });
    expect(mockApi.delete).toHaveBeenCalledWith(
      '/projects/1/cucumber-import/skips/folder/123?cucumberProjectId=cp1',
    );
  });

  it('removeSkip URL-encodes special characters in entityId', () => {
    cucumberImportApi.removeSkip(1, { cucumberProjectId: 'cp1', entityType: 'scenario', entityId: 's1/2' });
    expect(mockApi.delete).toHaveBeenCalledWith(
      '/projects/1/cucumber-import/skips/scenario/s1%2F2?cucumberProjectId=cp1',
    );
  });
});
