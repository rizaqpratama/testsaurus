import { api, buildQueryString } from './client';
import type {
  ApiResponse,
  CucumberFolder,
  CucumberScenario,
  CucumberImportResult,
} from '@/types';

export interface CucumberScenariosResponse {
  data: CucumberScenario[];
  meta: {
    timestamp: string;
    total: number;
    page: number;
    perPage: number;
    pages: number;
  };
}

export const cucumberImportApi = {
  listFolders: (testsaurusProjectId: number, cucumberProjectId: string, parentFolderId?: string) => {
    const params: Record<string, unknown> = { testsaurusProjectId };
    if (parentFolderId) params.parentFolderId = parentFolderId;
    return api.get<ApiResponse<CucumberFolder[]>>(
      `/cucumber-import/projects/${cucumberProjectId}/folders${buildQueryString(params)}`,
    );
  },

  listScenarios: (
    testsaurusProjectId: number,
    cucumberProjectId: string,
    options: { folderId?: string; page?: number; perPage?: number; search?: string } = {},
  ) => {
    const params: Record<string, unknown> = { testsaurusProjectId };
    if (options.folderId) params.folderId = options.folderId;
    if (options.page) params.page = options.page;
    if (options.perPage) params.perPage = options.perPage;
    if (options.search) params.search = options.search;
    return api.get<CucumberScenariosResponse>(
      `/cucumber-import/projects/${cucumberProjectId}/scenarios${buildQueryString(params)}`,
    );
  },

  importScenarios: (
    testsaurusProjectId: number,
    body: {
      cucumberProjectId: string;
      scenarios: CucumberScenario[];
      targetFolderId: number;
    },
  ) =>
    api.post<ApiResponse<CucumberImportResult>>(
      `/projects/${testsaurusProjectId}/cucumber-import`,
      body,
    ),

  createSkip: (
    testsaurusProjectId: number,
    body: {
      cucumberProjectId: string;
      entityType: 'folder' | 'scenario';
      entityId: string;
      reason?: string;
    },
  ) =>
    api.post<ApiResponse<{ id: number }>>(
      `/projects/${testsaurusProjectId}/cucumber-import/skips`,
      body,
    ),

  removeSkip: (
    testsaurusProjectId: number,
    body: {
      cucumberProjectId: string;
      entityType: 'folder' | 'scenario';
      entityId: string;
    },
  ) =>
    api.delete<void>(
      `/projects/${testsaurusProjectId}/cucumber-import/skips/${body.entityType}/${encodeURIComponent(body.entityId)}${buildQueryString({ cucumberProjectId: body.cucumberProjectId })}`,
    ),
};