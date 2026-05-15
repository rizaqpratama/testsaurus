import { describe, it, expect, vi, beforeEach } from 'vitest';
import { auditLogsApi } from './audit-logs';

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
  buildQueryString: vi.fn((p: Record<string, unknown>) =>
    Object.entries(p).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${v}`).join('&') ? '?' + Object.entries(p).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${v}`).join('&') : '',
  ),
}));

describe('auditLogsApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('listByEntity calls GET /projects/:id/audit-logs with entityType, entityId, limit', () => {
    auditLogsApi.listByEntity(1, 'test-case', 42, 25);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/audit-logs?entityType=test-case&entityId=42&limit=25');
  });

  it('listByEntity defaults limit to 50', () => {
    auditLogsApi.listByEntity(1, 'test-case', 42);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/audit-logs?entityType=test-case&entityId=42&limit=50');
  });

  it('getEntityActors calls GET /projects/:id/audit-logs/actors with entityType, entityId', () => {
    auditLogsApi.getEntityActors(1, 'test-case', 42);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/audit-logs/actors?entityType=test-case&entityId=42');
  });

  it('listForEntity calls GET /projects/:id/audit-logs with entityType, entityId, limit', () => {
    auditLogsApi.listForEntity(1, 'test-case', 42, 10);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/audit-logs?entityType=test-case&entityId=42&limit=10');
  });

  it('listForEntity defaults limit to 5', () => {
    auditLogsApi.listForEntity(1, 'test-case', 42);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/audit-logs?entityType=test-case&entityId=42&limit=5');
  });
});