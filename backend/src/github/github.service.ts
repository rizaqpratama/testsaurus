import {
  Injectable,
  BadRequestException,
  HttpException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DEFAULT_GITHUB_BRANCH, sortTestDataProfileNames, type TestDataProfileSummary } from '@testsaurus/shared';
import { Project } from '../projects/project.entity';
import { IdentityFacade } from '../identity/public/identity.facade';

const TEST_DATA_YML_PATTERN = /^tests\/data\/(.+)\.yml$/;
const GITHUB_WORKFLOW_FILE_PATTERN = /^\.github\/workflows\/[^/]+\.(ya?ml)$/i;

@Injectable()
export class GithubService {
  private readonly logger = new Logger(GithubService.name);

  constructor(
    private readonly usersService: IdentityFacade,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
  ) {}

  headers(token: string): Record<string, string> {
    return {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    };
  }

  async listRepos(projectId: number, userId: number): Promise<Array<{ name: string; fullName: string; owner: string; private: boolean }>> {
    const { owner, token } = await this.resolve(projectId, userId);

    const orgRepos = await this.fetchOrgRepos(token, owner);
    if (orgRepos !== null) {
      this.logger.log(
        `listRepos: projectId=${projectId} owner="${owner}" via /orgs/{owner}/repos returned ${orgRepos.length} repo(s)`,
      );
      return orgRepos;
    }

    const res = await this.ghFetch(
      token,
      'https://api.github.com/user/repos?per_page=100&affiliation=owner,collaborator,organization_member',
    );
    const data = (await res.json()) as GithubRepoPayload[];
    const ownerLower = owner.toLowerCase();
    const ownerLogins = [...new Set(data.map((r) => r.owner.login))];
    const filtered = data.filter((r) => r.owner.login.toLowerCase() === ownerLower);
    this.logger.log(
      `listRepos: projectId=${projectId} owner="${owner}" via /user/repos fetched ${data.length} repo(s), ` +
        `owners seen=[${ownerLogins.join(', ')}], matched ${filtered.length} repo(s)`,
    );
    return filtered.map((r) => this.mapRepo(r));
  }

  async listWorkflows(
    projectId: number,
    repoName: string,
    userId: number,
    ref?: string,
  ): Promise<Array<{ id: number; name: string; path: string; state: string }>> {
    const { owner, token } = await this.resolve(projectId, userId);
    const repoBase = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`;
    const branchRef = await this.resolveWorkflowListingRef(token, repoBase, ref);
    const workflows = await this.listWorkflowFilesAtRef(token, repoBase, branchRef);
    workflows.sort((left, right) => left.path.localeCompare(right.path));
    return workflows;
  }

  private async resolveWorkflowListingRef(
    token: string,
    repoBase: string,
    ref?: string,
  ): Promise<string> {
    const trimmed = ref?.trim();
    if (trimmed) return trimmed;

    try {
      const repoRes = await this.ghFetch(token, repoBase);
      const repo = (await repoRes.json()) as { default_branch?: string };
      const defaultBranch = repo.default_branch?.trim();
      if (defaultBranch) return defaultBranch;
    } catch (err) {
      if (!(err instanceof NotFoundException)) {
        throw err;
      }
    }

    return DEFAULT_GITHUB_BRANCH;
  }

  private async listWorkflowFilesAtRef(
    token: string,
    repoBase: string,
    branchRef: string,
  ): Promise<Array<{ id: number; name: string; path: string; state: string }>> {
    try {
      const contentsRes = await this.ghFetch(
        token,
        `${repoBase}/contents/.github/workflows?ref=${encodeURIComponent(branchRef)}`,
      );
      const payload = (await contentsRes.json()) as GithubContentsPayload | GithubContentsPayload[];
      const entries = Array.isArray(payload) ? payload : [payload];
      return entries
        .filter((entry) => entry.type === 'file' && typeof entry.path === 'string')
        .map((entry) => this.mapWorkflowFile(entry.path))
        .filter((workflow): workflow is { id: number; name: string; path: string; state: string } => workflow !== null);
    } catch (err) {
      if (err instanceof NotFoundException) {
        return [];
      }
      throw err;
    }
  }

  async listBranches(
    projectId: number,
    repoName: string,
    userId: number,
  ): Promise<Array<{ name: string; commitSha: string; protected: boolean }>> {
    const { owner, token } = await this.resolve(projectId, userId);
    const branches: Array<{ name: string; commitSha: string; protected: boolean }> = [];

    for (let page = 1; ; page += 1) {
      const res = await this.ghFetch(
        token,
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/branches?per_page=100&page=${page}`,
      );
      const data = (await res.json()) as GithubBranchPayload[];
      branches.push(...data.map((branch) => ({
        name: branch.name,
        commitSha: branch.commit.sha,
        protected: branch.protected,
      })));
      if (data.length < 100) break;
    }

    return branches;
  }

  async listTestDataProfiles(
    projectId: number,
    repoName: string,
    userId: number,
    ref?: string,
  ): Promise<TestDataProfileSummary[]> {
    const branchRef = ref?.trim() || DEFAULT_GITHUB_BRANCH;

    const { owner, token } = await this.resolve(projectId, userId);
    const repoBase = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`;

    let commitSha: string;
    try {
      const commitRes = await this.ghFetch(token, `${repoBase}/commits/${encodeURIComponent(branchRef)}`);
      const commitData = (await commitRes.json()) as { sha?: string };
      commitSha = commitData.sha?.trim() ?? '';
      if (!commitSha) {
        return [];
      }
    } catch (err) {
      if (err instanceof NotFoundException) {
        return [];
      }
      throw err;
    }

    let treeEntries: GithubTreeEntryPayload[];
    try {
      const treeRes = await this.ghFetch(
        token,
        `${repoBase}/git/trees/${encodeURIComponent(commitSha)}?recursive=1`,
      );
      const treeData = (await treeRes.json()) as { tree?: GithubTreeEntryPayload[] };
      treeEntries = treeData.tree ?? [];
    } catch (err) {
      if (err instanceof NotFoundException) {
        return [];
      }
      throw err;
    }

    const profiles = treeEntries
      .filter((entry) => entry.type === 'blob' && typeof entry.path === 'string')
      .map((entry) => this.mapTestDataProfile(entry.path!))
      .filter((profile): profile is TestDataProfileSummary => profile !== null);

    profiles.sort((left, right) => {
      const [first] = sortTestDataProfileNames([left.name, right.name]);
      if (first === left.name) return -1;
      if (first === right.name) return 1;
      return left.name.localeCompare(right.name);
    });

    return profiles;
  }

  private mapWorkflowFile(path: string): { id: number; name: string; path: string; state: string } | null {
    if (!GITHUB_WORKFLOW_FILE_PATTERN.test(path)) return null;

    const fileName = path.split('/').pop() ?? path;
    const name = fileName.replace(/\.(ya?ml)$/i, '');
    return { id: this.syntheticWorkflowId(path), name, path, state: 'active' };
  }

  private syntheticWorkflowId(path: string): number {
    let hash = 0;
    for (let index = 0; index < path.length; index += 1) {
      hash = (Math.imul(31, hash) + path.charCodeAt(index)) | 0;
    }
    return Math.abs(hash);
  }

  private mapTestDataProfile(path: string): TestDataProfileSummary | null {
    const match = TEST_DATA_YML_PATTERN.exec(path);
    if (!match) return null;

    const relativeStem = match[1];
    const basename = relativeStem.split('/').pop() ?? relativeStem;
    if (basename === 'config') return null;

    return { name: relativeStem, path };
  }

  private mapRepo(r: GithubRepoPayload): { name: string; fullName: string; owner: string; private: boolean } {
    return { name: r.name, fullName: r.full_name, owner: r.owner.login, private: r.private };
  }

  private async fetchOrgRepos(
    token: string,
    owner: string,
  ): Promise<Array<{ name: string; fullName: string; owner: string; private: boolean }> | null> {
    const res = await fetch(
      `https://api.github.com/orgs/${encodeURIComponent(owner)}/repos?per_page=100&type=all`,
      { headers: this.headers(token) },
    );
    if (res.status === 404) return null;
    if (!res.ok) return this.mapGithubError(res);
    const data = (await res.json()) as GithubRepoPayload[];
    return data.map((r) => this.mapRepo(r));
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
  ): Promise<{ status: string; conclusion: string | null }> {
    const res = await this.ghFetch(
      token,
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/actions/runs/${encodeURIComponent(githubRunId)}`,
    );
    const data = (await res.json()) as { status?: string; conclusion?: string | null };
    return { status: data.status ?? 'unknown', conclusion: data.conclusion ?? null };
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
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/actions/runs/${encodeURIComponent(githubRunId)}/attempts/${encodeURIComponent(String(attempt))}`,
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
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/actions/runs/${encodeURIComponent(githubRunId)}/cancel`,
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
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/actions/runs/${encodeURIComponent(githubRunId)}/rerun-failed-jobs`,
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

  private async resolve(projectId: number, userId: number): Promise<{ owner: string; token: string }> {
    const token = await this.usersService.resolveGithubToken(userId);
    if (!token) {
      throw new BadRequestException('GitHub PAT not configured. Add it in Settings → Integrations.');
    }
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    const owner = project?.githubRepoOwner?.trim();
    if (!owner) {
      throw new BadRequestException('GitHub owner is not configured for this project.');
    }
    return { owner, token };
  }
}

type GithubRepoPayload = {
  name: string;
  full_name: string;
  owner: { login: string };
  private: boolean;
};

type GithubBranchPayload = {
  name: string;
  commit: { sha: string };
  protected: boolean;
};

type GithubTreeEntryPayload = {
  path?: string;
  type?: string;
};

type GithubContentsPayload = {
  path: string;
  type: 'file' | 'dir' | 'symlink' | 'submodule';
};
