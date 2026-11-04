import type {
  TestRunReportOverview,
  TestRunReportPollStatus,
  TestRunReportScenarioDetail,
  TestRunReportTreeResponse,
  TestRunReportTreeView,
  AllureReportOutcome,
} from '@testsaurus/shared';
import { api, buildQueryString } from './client';
import type { ApiResponse } from '@/types';

export type ReportTreeQuery = {
  build: number;
  q?: string;
  outcome?: AllureReportOutcome;
  tag?: string;
  sort?: 'name' | 'outcome' | 'duration';
  offset?: number;
  limit?: number;
};

export const testRunReportsApi = {
  overview: (projectId: number, runId: number, build: number) =>
    api.get<ApiResponse<TestRunReportOverview>>(
      `/projects/${projectId}/test-runs/${runId}/reports?build=${build}`,
    ),

  status: (projectId: number, runId: number, build: number) =>
    api.get<ApiResponse<TestRunReportPollStatus>>(
      `/projects/${projectId}/test-runs/${runId}/reports/status?build=${build}`,
    ),

  tree: (projectId: number, runId: number, view: TestRunReportTreeView, query: ReportTreeQuery) => {
    const qs = buildQueryString(query as Record<string, unknown>);
    const segment = view === 'behaviors' ? 'behaviors' : view === 'packages' ? 'packages' : 'scenarios';
    return api.get<ApiResponse<TestRunReportTreeResponse>>(
      `/projects/${projectId}/test-runs/${runId}/reports/${segment}${qs}`,
    );
  },

  scenario: (
    projectId: number,
    runId: number,
    build: number,
    scenarioUuid: string,
    attempt?: string,
  ) => {
    const qs = buildQueryString({ build, ...(attempt ? { attempt } : {}) });
    return api.get<ApiResponse<TestRunReportScenarioDetail>>(
      `/projects/${projectId}/test-runs/${runId}/reports/scenarios/${scenarioUuid}${qs}`,
    );
  },

  regenerate: (projectId: number, runId: number, build: number) =>
    api.post<ApiResponse<TestRunReportPollStatus>>(
      `/projects/${projectId}/test-runs/${runId}/reports/regenerate?build=${build}`,
      {},
    ),

  attachmentUrl: (projectId: number, runId: number, attachmentId: string, inline?: boolean) => {
    const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
    const q = inline ? '?inline=1' : '';
    return `${base}/projects/${projectId}/test-runs/${runId}/reports/attachments/${attachmentId}${q}`;
  },
};
