// TEMPORARY — remove when Cucumber Studio migration is complete.

import { api } from './client';
import type {
  ApiResponse,
  CucumberFolder,
  CucumberScenario,
  CucumberImportResult,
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
  listFolders: (cucumberProjectId: string, parentFolderId?: string) => {
    const params = parentFolderId ? `?parentFolderId=${encodeURIComponent(parentFolderId)}` : '';
    return api.get<ApiResponse<CucumberFolder[]>>(
      `/cucumber-import/projects/${cucumberProjectId}/folders${params}`,
    );
  },

  listScenarios: (
    cucumberProjectId: string,
    options: { folderId?: string; page?: number; perPage?: number; search?: string } = {},
  ) => {
    const qs = new URLSearchParams();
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
      scenarios: CucumberScenario[];
      targetFolderId: number;
    },
  ) =>
    api.post<ApiResponse<CucumberImportResult>>(
      `/projects/${testsaurusProjectId}/cucumber-import`,
      body,
    ),
};
