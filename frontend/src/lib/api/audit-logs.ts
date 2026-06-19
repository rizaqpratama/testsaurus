import { api, buildQueryString } from './client';
import type { ApiResponse, PaginatedResponse } from '@/types';

export interface AuditActor {
  name: string;
  email: string | null;
  at: string;
}

export interface EntityActors {
  createdBy: AuditActor | null;
  updatedBy: AuditActor | null;
}

export type AuditAction = 'created' | 'updated' | 'deleted';

export interface AuditLogEntry {
  id: number;
  entityType: string;
  entityId: number;
  projectId: number;
  action: AuditAction;
  actorId: number | null;
  actorSub: string | null;
  diff: Record<string, unknown>;
  createdAt: string;
  actor?: {
    id: number;
    name: string;
    email: string;
  } | null;
}

export const auditLogsApi = {
  listByEntity(projectId: number, entityType: string, entityId: number, limit = 50) {
    return api.get<PaginatedResponse<AuditLogEntry>>(
      `/projects/${projectId}/audit-logs${buildQueryString({ entityType, entityId, limit })}`,
    );
  },

  getEntityActors(projectId: number, entityType: string, entityId: number) {
    return api.get<ApiResponse<EntityActors>>(
      `/projects/${projectId}/audit-logs/actors${buildQueryString({ entityType, entityId })}`,
    );
  },

  listForEntity(projectId: number, entityType: string, entityId: number, limit = 5) {
    return api.get<PaginatedResponse<AuditLogEntry>>(
      `/projects/${projectId}/audit-logs${buildQueryString({ entityType, entityId, limit })}`,
    );
  },
};