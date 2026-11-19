export abstract class GithubWorkflowClient {
  abstract apiBase(token: string): string;
  abstract headers(token: string): Record<string, string>;
  abstract getWorkflowRun(owner: string, repoName: string, token: string, githubRunId: string): Promise<{ status: string; conclusion: string | null; updatedAt?: Date | null }>;
  abstract getWorkflowRunAttempt(owner: string, repoName: string, token: string, githubRunId: string, attempt: number): Promise<{ runStartedAt: Date | null }>;
  abstract cancelWorkflowRun(owner: string, repoName: string, token: string, githubRunId: string): Promise<'accepted' | 'conflict'>;
  abstract rerunFailedJobs(owner: string, repoName: string, token: string, githubRunId: string): Promise<void>;
}
