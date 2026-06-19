import { describe, it, expect, vi, beforeEach } from 'vitest';
import { usersApi } from './users';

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

describe('usersApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sync calls POST /users/sync', () => {
    usersApi.sync({ email: 'a@b.com', name: 'Test User' });
    expect(mockApi.post).toHaveBeenCalledWith('/users/sync', { email: 'a@b.com', name: 'Test User' });
  });

  it('getMe calls GET /users/me', () => {
    usersApi.getMe();
    expect(mockApi.get).toHaveBeenCalledWith('/users/me');
  });

  it('updateJiraSettings calls PATCH /users/me/jira-settings', () => {
    usersApi.updateJiraSettings({ jiraToken: 'token123', jiraBaseUrl: 'https://jira.example.com' });
    expect(mockApi.patch).toHaveBeenCalledWith('/users/me/jira-settings', { jiraToken: 'token123', jiraBaseUrl: 'https://jira.example.com' });
  });

  it('updateBambooSettings calls PATCH /users/me/bamboo-settings', () => {
    usersApi.updateBambooSettings({ bambooToken: 'pat' });
    expect(mockApi.patch).toHaveBeenCalledWith('/users/me/bamboo-settings', { bambooToken: 'pat' });
  });

  it('updateConfluenceSettings calls PATCH /users/me/confluence-settings', () => {
    usersApi.updateConfluenceSettings({ confluenceToken: 'token', confluenceBaseUrl: 'https://conf.example.com' });
    expect(mockApi.patch).toHaveBeenCalledWith('/users/me/confluence-settings', { confluenceToken: 'token', confluenceBaseUrl: 'https://conf.example.com' });
  });

  it('updateCucumberSettings calls PATCH /users/me/cucumber-settings', () => {
    usersApi.updateCucumberSettings({ cucumberAccessToken: 'token' });
    expect(mockApi.patch).toHaveBeenCalledWith('/users/me/cucumber-settings', { cucumberAccessToken: 'token' });
  });

  it('listUsers calls GET /users', () => {
    usersApi.listUsers();
    expect(mockApi.get).toHaveBeenCalledWith('/users');
  });

  it('updateSuperAdmin calls PATCH /users/:id/super-admin', () => {
    usersApi.updateSuperAdmin(5, true);
    expect(mockApi.patch).toHaveBeenCalledWith('/users/5/super-admin', { isSuperAdmin: true });
  });

  it('getMyProjectRoles calls GET /projects/:id/members/me', () => {
    usersApi.getMyProjectRoles(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/members/me');
  });

  it('getProjectMembers calls GET /projects/:id/members', () => {
    usersApi.getProjectMembers(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/members');
  });

  it('addProjectMember calls POST /projects/:id/members', () => {
    usersApi.addProjectMember(1, { userId: 5, roleIds: [1, 2] });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/members', { userId: 5, roleIds: [1, 2] });
  });

  it('updateMemberRoles calls PATCH /projects/:id/members/:userId', () => {
    usersApi.updateMemberRoles(1, 5, [3]);
    expect(mockApi.patch).toHaveBeenCalledWith('/projects/1/members/5', { roleIds: [3] });
  });

  it('removeMember calls DELETE /projects/:id/members/:userId', () => {
    usersApi.removeMember(1, 5);
    expect(mockApi.delete).toHaveBeenCalledWith('/projects/1/members/5');
  });

  it('createApiKey calls POST /users/me/api-keys', () => {
    usersApi.createApiKey({ name: 'my-key', scopes: ['read'], expiresInDays: 30 });
    expect(mockApi.post).toHaveBeenCalledWith('/users/me/api-keys', { name: 'my-key', scopes: ['read'], expiresInDays: 30 });
  });

  it('listApiKeys calls GET /users/me/api-keys', () => {
    usersApi.listApiKeys();
    expect(mockApi.get).toHaveBeenCalledWith('/users/me/api-keys');
  });

  it('revokeApiKey calls DELETE /users/me/api-keys/:id', () => {
    usersApi.revokeApiKey(7);
    expect(mockApi.delete).toHaveBeenCalledWith('/users/me/api-keys/7');
  });
});
