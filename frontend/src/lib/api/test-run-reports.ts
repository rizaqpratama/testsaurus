import type {
  ApiResponse,
  RegenerateTestRunReport,
  ReportScenarioDetail,
  ReportScenarioFilters,
  ReportScenarioPage,
  TestRunReportOverview,
} from '@/types';
import { api, buildQueryString } from './client';

function reportsPath(projectId: number, runId: number) {
  return `/projects/${projectId}/test-runs/${runId}/reports`;
}

export const testRunReportsApi = {
  overview: (projectId: number, runId: number, build?: number, options?: Pick<RequestInit, 'signal'>) =>
    api.get<ApiResponse<TestRunReportOverview>>(
      `${reportsPath(projectId, runId)}${buildQueryString({ build })}`,
      options,
    ),

  scenarios: (
    projectId: number,
    runId: number,
    filters: ReportScenarioFilters,
    options?: Pick<RequestInit, 'signal'>,
  ) => {
    const { build, generation, q, outcome, suite, tags, sort, page, limit } = filters;
    const query = buildQueryString({ build, generation, q, outcome, suite, tags, sort, page, limit });
    return api.get<ApiResponse<ReportScenarioPage>>(
      `${reportsPath(projectId, runId)}/scenarios${query}`,
      options,
    );
  },

  scenario: (
    projectId: number,
    runId: number,
    scenarioId: string,
    params: Pick<ReportScenarioFilters, 'build' | 'generation'>,
    options?: Pick<RequestInit, 'signal'>,
  ) => api.get<ApiResponse<ReportScenarioDetail>>(
    `${reportsPath(projectId, runId)}/scenarios/${encodeURIComponent(scenarioId)}${buildQueryString(params)}`,
    options,
  ),

  attachment: (
    projectId: number,
    runId: number,
    attachmentId: string,
    params: Pick<ReportScenarioFilters, 'build' | 'generation'>,
  ) => api.download(
    `${reportsPath(projectId, runId)}/attachments/${encodeURIComponent(attachmentId)}${buildQueryString(params)}`,
  ),

  regenerate: (projectId: number, runId: number, request: RegenerateTestRunReport) =>
    api.post<ApiResponse<unknown>>(`${reportsPath(projectId, runId)}/regenerate`, request),
};
