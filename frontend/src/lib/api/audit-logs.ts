import { api } from './client';
import type { ApiResponse } from '@/types';

export interface AuditActor {
  name: string;
  email: string | null;
  at: string;
}

export interface EntityActors {
  createdBy: AuditActor | null;
  updatedBy: AuditActor | null;
}

export const auditLogsApi = {
  getEntityActors(projectId: number, entityType: string, entityId: number) {
    return api.get<ApiResponse<EntityActors>>(
      `/projects/${projectId}/audit-logs/actors?entityType=${entityType}&entityId=${entityId}`,
    );
  },
};
