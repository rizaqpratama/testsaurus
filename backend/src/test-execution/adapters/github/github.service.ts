import { BadRequestException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { githubApiBase } from './github-api-base';
import { GithubWorkflowClient } from '../../domain/github-workflow.client';
@Injectable()
export class GithubService extends GithubWorkflowClient {
  apiBase(token: string): string {
    return githubApiBase(token);
  }

  headers(token: string): Record<string, string> {
    return {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    };
  }

  private async ghFetch(token: string, url: string, init?: RequestInit): Promise<Response> {
    const res = await fetch(url, { ...init, headers: { ...this.headers(token), ...(init?.headers ?? {}) } });
    if (res.ok) return res;
    return this.mapGithubError(res);
  }

  async getWorkflowRun(
    owner: string,
    repoName: string,
    token: string,
    githubRunId: string,
  ): Promise<{ status: string; conclusion: string | null; updatedAt?: Date | null }> {
    const res = await this.ghFetch(
      token,
      `${githubApiBase(token)}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/actions/runs/${encodeURIComponent(githubRunId)}`,
    );
    const data = (await res.json()) as { status?: string; conclusion?: string | null; updated_at?: string | null };
    return {
      status: data.status ?? 'unknown',
      conclusion: data.conclusion ?? null,
      updatedAt: data.updated_at ? new Date(data.updated_at) : null,
    };
  }

  async getWorkflowRunAttempt(
    owner: string,
    repoName: string,
    token: string,
    githubRunId: string,
    attempt: number,
  ): Promise<{ runStartedAt: Date | null }> {
    const res = await this.ghFetch(
      token,
      `${githubApiBase(token)}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/actions/runs/${encodeURIComponent(githubRunId)}/attempts/${encodeURIComponent(String(attempt))}`,
    );
    const data = (await res.json()) as { run_started_at?: string | null };
    const runStartedAt = data.run_started_at ? new Date(data.run_started_at) : null;
    if (!runStartedAt || Number.isNaN(runStartedAt.getTime())) {
      return { runStartedAt: null };
    }
    return { runStartedAt };
  }

  async cancelWorkflowRun(
    owner: string,
    repoName: string,
    token: string,
    githubRunId: string,
  ): Promise<'accepted' | 'conflict'> {
    const res = await fetch(
      `${githubApiBase(token)}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/actions/runs/${encodeURIComponent(githubRunId)}/cancel`,
      { method: 'POST', headers: this.headers(token) },
    );
    if (res.status === 202) return 'accepted';
    if (res.status === 409) return 'conflict';
    const errorText = await res.text();
    if (res.status === 401 || res.status === 403) {
      throw new BadRequestException('GitHub rejected the cancellation. The token needs Actions write permission.');
    }
    throw new BadRequestException(`GitHub workflow cancellation failed: ${errorText || res.statusText}`);
  }

  async rerunFailedJobs(
    owner: string,
    repoName: string,
    token: string,
    githubRunId: string,
  ): Promise<void> {
    const res = await fetch(
      `${githubApiBase(token)}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/actions/runs/${encodeURIComponent(githubRunId)}/rerun-failed-jobs`,
      { method: 'POST', headers: this.headers(token) },
    );
    if (!res.ok) {
      const errorText = await res.text();
      throw new BadRequestException(`GitHub failed-jobs rerun failed: ${errorText || res.statusText}`);
    }
  }

  private async mapGithubError(res: Response): Promise<never> {
    const body = await res.text();
    if (res.status === 401 || res.status === 403) {
      if (/rate limit/i.test(body)) {
        throw new HttpException(
          'GitHub API rate limit exceeded. Try again later.',
          429,
        );
      }
      // Not UnauthorizedException: a 401 from our API means the Testsaurus
      // session is invalid and the frontend force-logs the user out. A bad
      // GitHub PAT is an integration problem, not an auth problem.
      throw new BadRequestException('GitHub rejected the PAT. Check its scopes and expiry.');
    }
    if (res.status === 404) {
      throw new NotFoundException('Repository not found for this owner.');
    }
    throw new BadRequestException(`GitHub API error: ${body || res.statusText}`);
  }
}
