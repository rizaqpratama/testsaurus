import { api } from './client';
import type {
  ApiResponse,
  ProjectBackupRecord,
  ProjectBackupRestoreResult,
  ProjectBackupValidationResult,
} from '@/types';

export const projectBackupsApi = {
  list: (projectId: number) =>
    api.get<ApiResponse<ProjectBackupRecord[]>>(`/projects/${projectId}/backups`),
  create: (projectId: number) =>
    api.post<ApiResponse<ProjectBackupRecord>>(`/projects/${projectId}/backups`, {}),
  remove: (projectId: number, backupId: number) =>
    api.delete<ApiResponse<{ deleted: true }>>(`/projects/${projectId}/backups/${backupId}`),
  download: (projectId: number, backupId: number) =>
    api.download(`/projects/${projectId}/backups/${backupId}/download`),
  validateRestore: (projectId: number, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.postForm<ApiResponse<ProjectBackupValidationResult>>(`/projects/${projectId}/restore/validate`, form);
  },
  restore: (projectId: number, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.postForm<ApiResponse<ProjectBackupRestoreResult>>(`/projects/${projectId}/restore`, form);
  },
};
