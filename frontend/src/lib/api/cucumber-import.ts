// TEMPORARY — remove when Cucumber Studio migration is complete.

import { api } from './client';
import type {
  ApiResponse,
  CucumberFolder,
  CucumberScenario,
  CucumberImportResult,
  CucumberImportMode,
  CucumberScenarioFolderPathMap,
} from '@/types';

// The TransformInterceptor spreads the service's { data, meta } into the top-level
// response, so pagination meta surfaces alongside timestamp rather than nested.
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
    const params = parentFolderId ? `?parentFolderId=${encodeURIComponent(parentFolderId)}` : '';
    return api.get<ApiResponse<CucumberFolder[]>>(
      `/cucumber-import/projects/${cucumberProjectId}/folders${params ? `${params}&` : '?'}testsaurusProjectId=${testsaurusProjectId}`,
    );
  },

  listScenarios: (
    testsaurusProjectId: number,
    cucumberProjectId: string,
    options: { folderId?: string; page?: number; perPage?: number; search?: string } = {},
  ) => {
    const qs = new URLSearchParams();
    qs.set('testsaurusProjectId', String(testsaurusProjectId));
    if (options.folderId) qs.set('folderId', options.folderId);
    if (options.page) qs.set('page', String(options.page));
    if (options.perPage) qs.set('perPage', String(options.perPage));
    if (options.search) qs.set('search', options.search);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return api.get<CucumberScenariosResponse>(
      `/cucumber-import/projects/${cucumberProjectId}/scenarios${query}`,
    );
  },

  importScenarios: (
    testsaurusProjectId: number,
    body: {
      cucumberProjectId: string;
      importMode: CucumberImportMode;
      testSuiteId: number;
      destinationParentFolderId?: number | null;
      destinationNewFolderName?: string | null;
      sourceFolderId?: string;
      scenarios: CucumberScenario[];
      scenarioFolderPaths?: CucumberScenarioFolderPathMap;
    },
  ) =>
    api.post<ApiResponse<CucumberImportResult>>(
      `/projects/${testsaurusProjectId}/cucumber-import`,
      body,
    ),

  syncFolders: (
    testsaurusProjectId: number,
    body: {
      cucumberProjectId: string;
      testSuiteId: number;
      sourceFolderId?: string;
      destinationParentFolderId?: number | null;
      destinationNewFolderName?: string | null;
    },
  ) =>
    api.post<ApiResponse<{ foldersCreated: number; foldersReused: number; folderIds: number[] }>>(
      `/projects/${testsaurusProjectId}/cucumber-import/sync-folders`,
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
      `/projects/${testsaurusProjectId}/cucumber-import/skips/${body.entityType}/${encodeURIComponent(body.entityId)}?cucumberProjectId=${encodeURIComponent(body.cucumberProjectId)}`,
    ),
};
