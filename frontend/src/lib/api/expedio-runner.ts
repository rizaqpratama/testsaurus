export const EXPEDIO_API_CONFIG = {
  BASE_URL: process.env.NEXT_PUBLIC_EXPEDIO_API_URL || 'http://qa-service.qa.tech.nv',
  ENDPOINTS: {
    JOB_STATUS: (bambooBuildKey: string) => `/qa-job/status/${bambooBuildKey}/merged`,
    TEST_CASES: (planKey: string, phase: string, queue: string, jobKey: string) =>
      `/qa-job/test-cases/${planKey}/${phase}/${queue}/${jobKey}/merged`,
    ALL_TEST_CASES: (planKey: string) => `/qa-job/test-cases/all/${planKey}`,
    ALL_BUILD_KEYS: () => `/qa-job/build-keys`,
  },
} as const;

export const QAX_API_CONFIG = {
  BASE_URL: process.env.NEXT_PUBLIC_QAX_API_URL || 'https://api-qa.ninjavan.co/global',
  ENDPOINTS: {
    BAMBOO_PROJECTS: () => `/quality-assurance/automation-project-test-management/projects`,
    BAMBOO_PLAN_DETAILS: (planKey: string) => `/quality-assurance/bamboo/plans/${planKey}`,
  },
} as const;

export interface BambooProject {
  id: number;
  is_valid: boolean;
  metabase_url: string | null;
  name: string;
  sprint_name: string | null;
  sprint_id: number | null;
  jira_board_id: number | null;
  jira_filter: string | null;
}

export interface BambooPlanDetails {
  bamboo_plan_key: string;
  bamboo_plan_name: string;
  created_at: number;
  cucumber_project_id: number;
  latest_build_number: number;
}

export interface FormattedJob {
  name: string;
  status: string;
  shortName: string;
  start_time: string | null;
  end_time: string | null;
  executor: string | null;
}

export interface FormattedQueue {
  name: string;
  jobs: FormattedJob[];
  status: string;
  agentId: string | null;
}

export interface FormattedPhase {
  phaseName: string;
  queues: FormattedQueue[];
}

export interface JobItem {
  phaseName: string;
  queueName: string;
  job: FormattedJob;
}

async function externalFetch<T>(url: string, errorMessage: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${errorMessage}: ${res.status}`);
  return res.json();
}

export async function fetchBambooProjects(): Promise<BambooProject[]> {
  const data = await externalFetch<unknown[]>(
    `${QAX_API_CONFIG.BASE_URL}${QAX_API_CONFIG.ENDPOINTS.BAMBOO_PROJECTS()}`,
    'Failed to fetch bamboo projects',
  );
  if (!Array.isArray(data)) throw new Error('Invalid data format');
  return data as BambooProject[];
}

export async function fetchBuildKeys(): Promise<string[]> {
  const data = await externalFetch<{ data: string[] }>(
    `${EXPEDIO_API_CONFIG.BASE_URL}${EXPEDIO_API_CONFIG.ENDPOINTS.ALL_BUILD_KEYS()}`,
    'Failed to fetch build keys',
  );
  if (!data?.data) throw new Error('Invalid data format');
  return data.data;
}

export async function fetchPlanDetails(planKey: string): Promise<BambooPlanDetails | null> {
  const url = `${QAX_API_CONFIG.BASE_URL}${QAX_API_CONFIG.ENDPOINTS.BAMBOO_PLAN_DETAILS(planKey)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.json() as Promise<BambooPlanDetails>;
}

export async function fetchAllTestCases(planKey: string): Promise<unknown[]> {
  const url = `${EXPEDIO_API_CONFIG.BASE_URL}${EXPEDIO_API_CONFIG.ENDPOINTS.ALL_TEST_CASES(planKey)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch test cases: ${res.status}`);
  const data = await res.json();
  if (!data?.data) throw new Error('Invalid data format');
  return (data.data as unknown[]).flat();
}

export async function fetchJobTestCases(
  buildKey: string,
  phase: string,
  queue: string,
  jobKey: string,
): Promise<unknown[]> {
  const url = `${EXPEDIO_API_CONFIG.BASE_URL}${EXPEDIO_API_CONFIG.ENDPOINTS.TEST_CASES(buildKey, phase, queue, jobKey)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch job test cases: ${res.status}`);
  const data = await res.json();
  if (!data?.data) throw new Error('Invalid data format');
  return (data.data as unknown[]).flat();
}