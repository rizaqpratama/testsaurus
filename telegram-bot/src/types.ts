export interface Project {
  id: number;
  name: string;
  slug: string;
  description?: string;
  color: string;
  tcPrefix?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Tag {
  id: number;
  name: string;
  color: string;
}

export interface TestCase {
  id: number;
  refId?: string | null;
  title: string;
  content: string;
  status: string;
  priority: string;
  automationTestCoverage: string;
  isEmbedded: boolean;
  tags: Tag[];
  folderId: number | null;
  projectId: number;
  createdAt: string;
  updatedAt: string;
}

export interface TestRunItem {
  id: number;
  testRunId: number;
  testCaseId: number;
  snapshotTitle?: string | null;
  executionStatus: string;
  assignedTo: string | null;
  notes: string | null;
  duration?: number | null;
  errorLog?: string | null;
  testCase?: TestCase;
}

export interface TestRun {
  id: number;
  name: string;
  description: string | null;
  status: string;
  executionMode?: string;
  scope?: string;
  branch?: string | null;
  commit?: string | null;
  projectId: number;
  testSuiteId?: number | null;
  testSuiteWorkflowId?: number | null;
  testSuiteBambooPlanId?: number | null;
  githubRunId?: string | null;
  githubWorkflowUrl?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  callbackReceivedAt?: string | null;
  items: TestRunItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    pages: number;
    timestamp: string;
  };
}
