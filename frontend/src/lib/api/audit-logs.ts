import { api } from './client';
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

<<<<<<< HEAD
export type AuditAction = 'created' | 'updated' | 'deleted';

=======
>>>>>>> c13f4d1
export interface AuditLogEntry {
  id: number;
  entityType: string;
  entityId: number;
  projectId: number;
<<<<<<< HEAD
  action: AuditAction;
  actorId: number | null;
  actorSub: string | null;
  /** created: { after }  |  updated: { before, after, changes: { field: { old, new } } }  |  deleted: { before } */
  diff: Record<string, any>;
  createdAt: string;
  actor: { id: number; name: string; email: string } | null;
=======
  action: 'created' | 'updated' | 'deleted';
  actorId: number | null;
  actorSub: string | null;
  diff: Record<string, unknown>;
  createdAt: string;
  actor?: {
    id: number;
    name: string;
    email: string;
  } | null;
>>>>>>> c13f4d1
}

export const auditLogsApi = {
  listByEntity(projectId: number, entityType: string, entityId: number, limit = 50) {
    const params = new URLSearchParams({
      entityType,
      entityId: String(entityId),
      limit: String(limit),
    });
    return api.get<PaginatedResponse<AuditLogEntry>>(
      `/projects/${projectId}/audit-logs?${params.toString()}`,
    );
  },

  getEntityActors(projectId: number, entityType: string, entityId: number) {
    return api.get<ApiResponse<EntityActors>>(
      `/projects/${projectId}/audit-logs/actors?entityType=${entityType}&entityId=${entityId}`,
    );
  },

  listForEntity(projectId: number, entityType: string, entityId: number, limit = 5) {
    return api.get<PaginatedResponse<AuditLogEntry>>(
      `/projects/${projectId}/audit-logs?entityType=${entityType}&entityId=${entityId}&limit=${limit}`,
    );
  },
};

