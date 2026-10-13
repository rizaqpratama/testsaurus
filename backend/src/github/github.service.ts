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
import { UsersService } from '../users/users.service';

const TEST_DATA_YML_PATTERN = /^tests\/data\/(.+)\.yml$/;

@Injectable()
export class GithubService {
  private readonly logger = new Logger(GithubService.name);

  constructor(
    private readonly usersService: UsersService,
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
  ): Promise<Array<{ id: number; name: string; path: string; state: string }>> {
    const { owner, token } = await this.resolve(projectId, userId);
    const res = await this.ghFetch(
      token,
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/actions/workflows`,
    );
    const data = (await res.json()) as { workflows?: Array<{ id: number; name: string; path: string; state: string }> };
    return (data.workflows ?? []).map((w) => ({ id: w.id, name: w.name, path: w.path, state: w.state }));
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

  async getWorkflowRunHeadSha(
    projectId: number,
    repoName: string,
    runId: string,
    userId: number,
    recordedOwner?: string,
  ): Promise<string> {
    const normalizedRunId = runId.trim();
    if (!/^\d+$/.test(normalizedRunId)) {
      throw new BadRequestException('The recorded GitHub Actions run ID is invalid.');
    }

    if (recordedOwner !== undefined && !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(recordedOwner)) {
      throw new BadRequestException('The recorded GitHub repository owner is invalid.');
    }
    const { owner: configuredOwner, token } = await this.resolve(projectId, userId);
    const owner = recordedOwner ?? configuredOwner;
    const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/actions/runs/${encodeURIComponent(normalizedRunId)}`;
    const response = await fetch(url, { headers: this.headers(token) });
    if (response.status === 404) {
      throw new NotFoundException(
        'GitHub could not access the recorded Actions run. Verify the run ID and that the linked GitHub token can read Actions runs in this repository.',
      );
    }
    if (!response.ok) return this.mapGithubError(response);

    const run = await response.json() as {
      head_sha?: unknown;
      head_repository?: { full_name?: unknown } | null;
    };
    const expectedRepository = `${owner}/${repoName}`.toLowerCase();
    const sourceRepository = typeof run.head_repository?.full_name === 'string'
      ? run.head_repository.full_name.toLowerCase()
      : null;
    if (sourceRepository && sourceRepository !== expectedRepository) {
      throw new BadRequestException('The recorded GitHub Actions run came from a different repository.');
    }

    const sha = typeof run.head_sha === 'string' ? run.head_sha.trim() : '';
    if (!/^[a-f\d]{40,64}$/i.test(sha)) {
      throw new BadRequestException('GitHub did not return a full commit SHA for the recorded workflow run.');
    }
    return sha;
  }

  async listTestDataProfiles(
    projectId: number,
    repoName: string,
    userId: number,
    ref?: string,
  ): Promise<TestDataProfileSummary[]> {
    const branchRef = ref?.trim() || DEFAULT_GITHUB_BRANCH;

    try {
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
    } catch (err) {
      if (err instanceof BadRequestException || err instanceof NotFoundException) {
        return [];
      }
      throw err;
    }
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

  private async ghFetch(token: string, url: string): Promise<Response> {
    const res = await fetch(url, { headers: this.headers(token) });
    if (res.ok) return res;
    return this.mapGithubError(res);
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
