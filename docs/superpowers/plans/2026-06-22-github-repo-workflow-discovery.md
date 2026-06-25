# GitHub Repo & Workflow Discovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the free-text `githubRepoName` and `workflowFile` inputs on the Project Plans & Workflows settings page with dropdowns populated from the GitHub REST API, using the user's saved PAT and the project's configured `githubRepoOwner`.

**Architecture:** A new backend `github` module owns all GitHub REST API plumbing and exposes two project-scoped read endpoints. The frontend swaps the two free-text inputs on each workflow row for `<Select>` dropdowns populated from those endpoints, with free-text fallback retained for error/edge cases. Caching is frontend in-memory only. The existing `TestRunsService.githubHeaders` private helper is extracted into the new `GithubService` so it lives in one place.

**Tech Stack:** NestJS 11, TypeORM, PostgreSQL (no DB changes), Next.js 15 App Router, React 19, Zustand, Tailwind CSS, Vitest, shared TypeScript types package.

**Spec:** `docs/superpowers/specs/2026-06-22-github-repo-workflow-discovery-design.md`

---

## File Structure

### New files

| File | Responsibility |
|------|---------------|
| `shared/src/index.ts` (modify) | Add `RepoSummary` and `WorkflowSummary` interfaces (canonical source) |
| `shared/src/index.d.ts` (modify) | Mirror the new interfaces in the parallel declaration file |
| `backend/src/github/dto/list-workflows.dto.ts` | Validate `repoName` query param |
| `backend/src/github/github.service.ts` | GitHub API calls: `listRepos`, `listWorkflows`, shared `headers()` |
| `backend/src/github/github.service.spec.ts` | Unit tests for `GithubService` |
| `backend/src/github/github.controller.ts` | Two GET endpoints with `@RequireScope(READ_FOLDERS)` |
| `backend/src/github/github.controller.spec.ts` | Controller wiring tests |
| `backend/src/github/github.module.ts` | NestJS module wiring |
| `frontend/src/lib/api/github.ts` | API client with in-memory cache |
| `frontend/src/lib/api/github.test.ts` | API client unit tests |

### Modified files

| File | Change |
|------|--------|
| `backend/src/app.module.ts` | Register `GithubModule` |
| `backend/src/test-runs/test-runs.module.ts` | Import `GithubModule` |
| `backend/src/test-runs/test-runs.service.ts` | Delete `githubHeaders`, inject `GithubService`, call `githubService.headers()` at 3 call sites |
| `backend/src/test-runs/test-runs.service.spec.ts` | Add `GithubService` mock |
| `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx` | Replace 2 free-text inputs per row with `<Select>` dropdowns + fallback + error states + refresh |
| `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx` | Add tests for new dropdown/error/fallback behavior |

---

## Task 1: Add shared types

**Files:**
- Modify: `shared/src/index.ts` (after line 37, after `TestSuiteWorkflow`)
- Modify: `shared/src/index.d.ts` (after the `TestSuiteWorkflow` interface)

- [ ] **Step 1: Add `RepoSummary` and `WorkflowSummary` to `shared/src/index.ts`**

Insert after the `TestSuiteWorkflow` interface (line 37):

```ts
export interface RepoSummary {
  name: string;
  fullName: string;
  owner: string;
  private: boolean;
}

export interface WorkflowSummary {
  id: number;
  name: string;
  path: string;
  state: string;
}
```

- [ ] **Step 2: Mirror the same interfaces in `shared/src/index.d.ts`**

Find the `TestSuiteWorkflow` interface in `shared/src/index.d.ts` and insert after its closing brace:

```ts
export interface RepoSummary {
    name: string;
    fullName: string;
    owner: string;
    private: boolean;
}
export interface WorkflowSummary {
    id: number;
    name: string;
    path: string;
    state: string;
}
```

(Use 4-space indentation to match the existing `.d.ts` style.)

- [ ] **Step 3: Run typecheck to verify**

Run: `npm run typecheck`
Expected: PASS (no errors referencing `RepoSummary` or `WorkflowSummary` because nothing consumes them yet)

- [ ] **Step 4: Commit**

```bash
git add shared/src/index.ts shared/src/index.d.ts
git commit -m "feat(shared): add RepoSummary and WorkflowSummary types for GitHub discovery"
```

---

## Task 2: Backend — `ListWorkflowsDto`

**Files:**
- Create: `backend/src/github/dto/list-workflows.dto.ts`

- [ ] **Step 1: Create the DTO file**

```ts
import { IsNotEmpty, IsString } from 'class-validator';

export class ListWorkflowsDto {
  @IsString()
  @IsNotEmpty()
  repoName: string;
}
```

- [ ] **Step 2: Commit**

```bash
git add backend/src/github/dto/list-workflows.dto.ts
git commit -m "feat(backend): add ListWorkflowsDto for github workflow listing"
```

---

## Task 3: Backend — `GithubService` with tests (TDD)

**Files:**
- Create: `backend/src/github/github.service.spec.ts`
- Create: `backend/src/github/github.service.ts`

- [ ] **Step 1: Write the failing test file**

Create `backend/src/github/github.service.spec.ts`:

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  UnauthorizedException,
  NotFoundException,
  TooManyRequestsException,
} from '@nestjs/common';
import { GithubService } from './github.service';
import { Project } from '../projects/project.entity';
import { UsersService } from '../users/users.service';

describe('GithubService', () => {
  let service: GithubService;
  let usersService: { resolveGithubToken: vi.Mock };
  let projectRepo: { findOne: vi.Mock };

  beforeEach(async () => {
    usersService = { resolveGithubToken: vi.fn() };
    projectRepo = { findOne: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GithubService,
        { provide: UsersService, useValue: usersService },
        { provide: getRepositoryToken(Project), useValue: projectRepo },
      ],
    }).compile();

    service = module.get<GithubService>(GithubService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('headers()', () => {
    it('returns GitHub API headers with bearer token', () => {
      const result = service.headers('ghp_test');
      expect(result.Authorization).toBe('Bearer ghp_test');
      expect(result.Accept).toBe('application/vnd.github+json');
      expect(result['X-GitHub-Api-Version']).toBe('2022-11-28');
    });
  });

  describe('listRepos()', () => {
    it('throws BadRequestException when PAT is not configured', async () => {
      usersService.resolveGithubToken.mockResolvedValue(null);

      await expect(service.listRepos(1, 1)).rejects.toThrow(BadRequestException);
      await expect(service.listRepos(1, 1)).rejects.toThrow('GitHub PAT not configured');
    });

    it('throws BadRequestException when owner is not configured', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: null });

      await expect(service.listRepos(1, 1)).rejects.toThrow(BadRequestException);
      await expect(service.listRepos(1, 1)).rejects.toThrow('GitHub owner is not configured');
    });

    it('filters repos to the configured owner and maps fields', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });

      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => [
          { name: 'repo-a', full_name: 'my-org/repo-a', owner: { login: 'my-org' }, private: true },
          { name: 'repo-b', full_name: 'my-org/repo-b', owner: { login: 'my-org' }, private: false },
          { name: 'other', full_name: 'other-org/other', owner: { login: 'other-org' }, private: false },
        ],
      } as any);

      const result = await service.listRepos(1, 1);

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ name: 'repo-a', fullName: 'my-org/repo-a', owner: 'my-org', private: true });
      expect(result[1]).toEqual({ name: 'repo-b', fullName: 'my-org/repo-b', owner: 'my-org', private: false });
      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.github.com/user/repos?per_page=100&affiliation=owner,collaborator',
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer ghp_test' }) }),
      );
    });

    it('returns empty array when GitHub returns no repos', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => [] } as any);

      const result = await service.listRepos(1, 1);
      expect(result).toEqual([]);
    });

    it('throws UnauthorizedException on GitHub 401', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 401, text: async () => 'Bad credentials' } as any);

      await expect(service.listRepos(1, 1)).rejects.toThrow(UnauthorizedException);
    });

    it('throws TooManyRequestsException on 403 with rate limit body', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 403, text: async () => 'API rate limit exceeded' } as any);

      await expect(service.listRepos(1, 1)).rejects.toThrow(TooManyRequestsException);
    });

    it('throws UnauthorizedException on 403 without rate limit', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 403, text: async () => 'Forbidden' } as any);

      await expect(service.listRepos(1, 1)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('listWorkflows()', () => {
    beforeEach(() => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
    });

    it('maps workflow fields correctly', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          workflows: [
            { id: 101, name: 'CI', path: '.github/workflows/ci.yml', state: 'active' },
            { id: 102, name: 'Release', path: '.github/workflows/release.yml', state: 'disabled_manually' },
          ],
        }),
      } as any);

      const result = await service.listWorkflows(1, 'repo-a', 1);

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ id: 101, name: 'CI', path: '.github/workflows/ci.yml', state: 'active' });
      expect(result[1]).toEqual({ id: 102, name: 'Release', path: '.github/workflows/release.yml', state: 'disabled_manually' });
    });

    it('returns empty array when workflows property is absent', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({}) } as any);

      const result = await service.listWorkflows(1, 'repo-a', 1);
      expect(result).toEqual([]);
    });

    it('throws NotFoundException on GitHub 404', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 404, text: async () => 'Not Found' } as any);

      await expect(service.listWorkflows(1, 'missing-repo', 1)).rejects.toThrow(NotFoundException);
    });

    it('encodes owner and repo name in the URL', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ workflows: [] }) } as any);

      await service.listWorkflows(1, 'repo with spaces', 1);

      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.github.com/repos/my-org/repo%20with%20spaces/actions/workflows',
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer ghp_test' }) }),
      );
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run backend/src/github/github.service.spec.ts`
Expected: FAIL — `GithubService` is not defined (file doesn't exist yet)

- [ ] **Step 3: Write the `GithubService` implementation**

Create `backend/src/github/github.service.ts`:

```ts
import {
  Injectable,
  BadRequestException,
  UnauthorizedException,
  NotFoundException,
  TooManyRequestsException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../projects/project.entity';
import { UsersService } from '../users/users.service';

@Injectable()
export class GithubService {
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
    const res = await this.ghFetch(
      token,
      'https://api.github.com/user/repos?per_page=100&affiliation=owner,collaborator',
    );
    const data = (await res.json()) as Array<{
      name: string;
      full_name: string;
      owner: { login: string };
      private: boolean;
    }>;
    return data
      .filter((r) => r.owner.login === owner)
      .map((r) => ({ name: r.name, fullName: r.full_name, owner: r.owner.login, private: r.private }));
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

  private async ghFetch(token: string, url: string): Promise<Response> {
    const res = await fetch(url, { headers: this.headers(token) });
    if (res.ok) return res;
    return this.mapGithubError(res);
  }

  private async mapGithubError(res: Response): Promise<never> {
    const body = await res.text();
    if (res.status === 401 || res.status === 403) {
      if (/rate limit/i.test(body)) {
        throw new TooManyRequestsException('GitHub API rate limit exceeded. Try again later.');
      }
      throw new UnauthorizedException('GitHub rejected the PAT. Check its scopes and expiry.');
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run backend/src/github/github.service.spec.ts`
Expected: PASS (all 11 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/src/github/github.service.ts backend/src/github/github.service.spec.ts
git commit -m "feat(backend): add GithubService with listRepos and listWorkflows"
```

---

## Task 4: Backend — `GithubController` with tests (TDD)

**Files:**
- Create: `backend/src/github/github.controller.spec.ts`
- Create: `backend/src/github/github.controller.ts`

- [ ] **Step 1: Write the failing test file**

Create `backend/src/github/github.controller.spec.ts`:

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { GithubController } from './github.controller';
import { GithubService } from './github.service';
import { User } from '../users/user.entity';
import { Reflector } from '@nestjs/core';

describe('GithubController', () => {
  let controller: GithubController;
  let service: { listRepos: vi.Mock; listWorkflows: vi.Mock };

  const mockUser = { id: 1, auth0Sub: 'sub|123' } as User;
  const mockReq = { user: mockUser };

  beforeEach(async () => {
    service = {
      listRepos: vi.fn(),
      listWorkflows: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [GithubController],
      providers: [
        { provide: GithubService, useValue: service },
        Reflector,
      ],
    }).compile();

    controller = module.get<GithubController>(GithubController);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('listRepos', () => {
    it('calls service.listRepos with projectId and userId', async () => {
      const expected = [{ name: 'repo-a', fullName: 'my-org/repo-a', owner: 'my-org', private: true }];
      service.listRepos.mockResolvedValue(expected);

      const result = await controller.listRepos(5, mockReq as any);

      expect(result).toBe(expected);
      expect(service.listRepos).toHaveBeenCalledWith(5, 1);
    });
  });

  describe('listWorkflows', () => {
    it('calls service.listWorkflows with projectId, repoName, and userId', async () => {
      const expected = [{ id: 1, name: 'CI', path: '.github/workflows/ci.yml', state: 'active' }];
      service.listWorkflows.mockResolvedValue(expected);

      const result = await controller.listWorkflows(5, { repoName: 'repo-a' }, mockReq as any);

      expect(result).toBe(expected);
      expect(service.listWorkflows).toHaveBeenCalledWith(5, 'repo-a', 1);
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run backend/src/github/github.controller.spec.ts`
Expected: FAIL — `GithubController` is not defined

- [ ] **Step 3: Write the controller implementation**

Create `backend/src/github/github.controller.ts`:

```ts
import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Req,
} from '@nestjs/common';
import { GithubService } from './github.service';
import { ListWorkflowsDto } from './dto/list-workflows.dto';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { User } from '../users/user.entity';

@Controller('projects/:projectId/github')
export class GithubController {
  constructor(private readonly service: GithubService) {}

  @Get('repos')
  @RequireScope(Scope.READ_FOLDERS)
  listRepos(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
  ) {
    return this.service.listRepos(projectId, req.user.id);
  }

  @Get('workflows')
  @RequireScope(Scope.READ_FOLDERS)
  listWorkflows(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() dto: ListWorkflowsDto,
    @Req() req: { user: User },
  ) {
    return this.service.listWorkflows(projectId, dto.repoName, req.user.id);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run backend/src/github/github.controller.spec.ts`
Expected: PASS (both tests)

- [ ] **Step 5: Commit**

```bash
git add backend/src/github/github.controller.ts backend/src/github/github.controller.spec.ts
git commit -m "feat(backend): add GithubController with repos and workflows endpoints"
```

---

## Task 5: Backend — `GithubModule` and register in `AppModule`

**Files:**
- Create: `backend/src/github/github.module.ts`
- Modify: `backend/src/app.module.ts`

- [ ] **Step 1: Create the module file**

Create `backend/src/github/github.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Project } from '../projects/project.entity';
import { GithubController } from './github.controller';
import { GithubService } from './github.service';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [TypeOrmModule.forFeature([Project]), UsersModule],
  controllers: [GithubController],
  providers: [GithubService],
  exports: [GithubService],
})
export class GithubModule {}
```

- [ ] **Step 2: Register `GithubModule` in `AppModule`**

In `backend/src/app.module.ts`:

Add the import after the `TestSuitesModule` import (line 25):
```ts
import { GithubModule } from './github/github.module';
```

Add `GithubModule` to the `imports` array (after `TestSuitesModule` on line 58):
```ts
    TestSuitesModule,
    GithubModule,
```

- [ ] **Step 3: Run typecheck to verify**

Run: `npm run typecheck`
Expected: PASS

- [ ] **Step 4: Run all backend tests to verify no regressions**

Run: `npm run test:backend`
Expected: PASS (all existing tests still pass; new github tests pass)

- [ ] **Step 5: Commit**

```bash
git add backend/src/github/github.module.ts backend/src/app.module.ts
git commit -m "feat(backend): register GithubModule in AppModule"
```

---

## Task 6: Backend — Refactor `TestRunsService` to use shared `GithubService.headers`

**Files:**
- Modify: `backend/src/test-runs/test-runs.module.ts`
- Modify: `backend/src/test-runs/test-runs.service.ts`
- Modify: `backend/src/test-runs/test-runs.service.spec.ts`

- [ ] **Step 1: Update `TestRunsModule` to import `GithubModule`**

In `backend/src/test-runs/test-runs.module.ts`:

Add import after `UsersModule` import (line 19):
```ts
import { GithubModule } from '../github/github.module';
```

Add `GithubModule` to the `imports` array. Change line 22 from:
```ts
  imports: [TypeOrmModule.forFeature([TestRun, TestRunItem, TestRunArtifact, TestRunSnapshot, TestRunIngest, TestRunBambooBuild, TestCase, TestSuite, TestSuiteWorkflow, TestSuiteBambooPlan, Project]), StorageModule, AuditLogModule, JiraModule, UsersModule],
```
to:
```ts
  imports: [TypeOrmModule.forFeature([TestRun, TestRunItem, TestRunArtifact, TestRunSnapshot, TestRunIngest, TestRunBambooBuild, TestCase, TestSuite, TestSuiteWorkflow, TestSuiteBambooPlan, Project]), StorageModule, AuditLogModule, JiraModule, UsersModule, GithubModule],
```

- [ ] **Step 2: Update `TestRunsService` — inject `GithubService` and delete `githubHeaders`**

In `backend/src/test-runs/test-runs.service.ts`:

Add `GithubService` to the imports (after line 31, `import { UsersService } from '../users/users.service';`):
```ts
import { GithubService } from '../github/github.service';
```

Add `githubService` as a constructor parameter. Find the constructor (search for `constructor(`) and add `private readonly githubService: GithubService,` to the parameter list (alongside `usersService` and the other injected services).

Delete the private `githubHeaders` method (lines 1540–1547):
```ts
  private githubHeaders(token: string): Record<string, string> {
    return {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    };
  }
```

Replace the three call sites that called `this.githubHeaders(token)`:

1. Line ~904: `headers: this.githubHeaders(githubToken),` → `headers: this.githubService.headers(githubToken),`
2. Line ~1525: `headers: this.githubHeaders(target.token),` → `headers: this.githubService.headers(target.token),`
3. Line ~1558: `{ headers: this.githubHeaders(token) },` → `{ headers: this.githubService.headers(token) },`

- [ ] **Step 3: Update `TestRunsService` spec — add `GithubService` mock**

In `backend/src/test-runs/test-runs.service.spec.ts`:

Add `GithubService` to the imports (after line 18, `import { UsersService } from '../users/users.service';`):
```ts
import { GithubService } from '../github/github.service';
```

Add the mock variable (after line 63, `let usersService: ...`):
```ts
  let githubService: { headers: vi.Mock };
```

Initialize the mock in `beforeEach` (after line 80, `usersService = { ... }`):
```ts
    githubService = { headers: vi.fn().mockReturnValue({
      Authorization: 'Bearer test-token',
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    }) };
```

Add the provider to the test module (after line 99, `{ provide: UsersService, useValue: usersService },`):
```ts
        { provide: GithubService, useValue: githubService },
```

- [ ] **Step 4: Run backend tests to verify**

Run: `npm run test:backend`
Expected: PASS (all tests pass; `TestRunsService` now uses the injected `GithubService.headers`)

- [ ] **Step 5: Run typecheck**

Run: `npm run typecheck`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add backend/src/test-runs/test-runs.module.ts backend/src/test-runs/test-runs.service.ts backend/src/test-runs/test-runs.service.spec.ts
git commit -m "refactor(backend): extract githubHeaders into shared GithubService"
```

---

## Task 7: Frontend — API client with in-memory cache and tests (TDD)

**Files:**
- Create: `frontend/src/lib/api/github.test.ts`
- Create: `frontend/src/lib/api/github.ts`

- [ ] **Step 1: Write the failing test file**

Create `frontend/src/lib/api/github.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { githubApi } from './github';

const { mockApi } = vi.hoisted(() => ({
  mockApi: {
    get: vi.fn(),
  },
}));

vi.mock('./client', () => ({
  api: mockApi,
  getAuthHeaders: vi.fn(),
  streamSSE: vi.fn(),
  setAccessToken: vi.fn(),
  buildQueryString: vi.fn((params: Record<string, unknown>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    const str = qs.toString();
    return str ? `?${str}` : '';
  }),
}));

describe('githubApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    githubApi.refresh();
  });

  it('listRepos calls GET /projects/:id/github/repos', async () => {
    mockApi.get.mockResolvedValue({ data: [{ name: 'repo-a', fullName: 'my-org/repo-a', owner: 'my-org', private: true }] });
    await githubApi.listRepos(5);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/5/github/repos');
  });

  it('listWorkflows calls GET /projects/:id/github/workflows with repoName query param', async () => {
    mockApi.get.mockResolvedValue({ data: [] });
    await githubApi.listWorkflows(5, 'repo-a');
    expect(mockApi.get).toHaveBeenCalledWith('/projects/5/github/workflows?repoName=repo-a');
  });

  it('caches repos on second call without re-fetching', async () => {
    mockApi.get.mockResolvedValue({ data: [{ name: 'repo-a', fullName: 'my-org/repo-a', owner: 'my-org', private: false }] });

    await githubApi.listRepos(5);
    await githubApi.listRepos(5);

    expect(mockApi.get).toHaveBeenCalledTimes(1);
  });

  it('caches workflows per projectId+repoName', async () => {
    mockApi.get.mockResolvedValue({ data: [] });

    await githubApi.listWorkflows(5, 'repo-a');
    await githubApi.listWorkflows(5, 'repo-a');
    await githubApi.listWorkflows(5, 'repo-b');

    expect(mockApi.get).toHaveBeenCalledTimes(2);
  });

  it('refresh() clears both caches', async () => {
    mockApi.get.mockResolvedValue({ data: [] });

    await githubApi.listRepos(5);
    await githubApi.listWorkflows(5, 'repo-a');

    githubApi.refresh();

    await githubApi.listRepos(5);
    await githubApi.listWorkflows(5, 'repo-a');

    expect(mockApi.get).toHaveBeenCalledTimes(4);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run frontend/src/lib/api/github.test.ts`
Expected: FAIL — `githubApi` is not defined (file doesn't exist yet)

- [ ] **Step 3: Write the API client implementation**

Create `frontend/src/lib/api/github.ts`:

```ts
import { api, buildQueryString } from './client';
import type { ApiResponse, RepoSummary, WorkflowSummary } from '@/types';

const repoCache = new Map<number, RepoSummary[]>();
const workflowCache = new Map<string, WorkflowSummary[]>();

export const githubApi = {
  listRepos: async (projectId: number): Promise<ApiResponse<RepoSummary[]>> => {
    const cached = repoCache.get(projectId);
    if (cached) return { data: cached } as ApiResponse<RepoSummary[]>;
    const res = await api.get<ApiResponse<RepoSummary[]>>(`/projects/${projectId}/github/repos`);
    repoCache.set(projectId, res.data);
    return res;
  },

  listWorkflows: async (projectId: number, repoName: string): Promise<ApiResponse<WorkflowSummary[]>> => {
    const key = `${projectId}:${repoName}`;
    const cached = workflowCache.get(key);
    if (cached) return { data: cached } as ApiResponse<WorkflowSummary[]>;
    const qs = buildQueryString({ repoName });
    const res = await api.get<ApiResponse<WorkflowSummary[]>>(`/projects/${projectId}/github/workflows${qs}`);
    workflowCache.set(key, res.data);
    return res;
  },

  refresh: () => {
    repoCache.clear();
    workflowCache.clear();
  },
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run frontend/src/lib/api/github.test.ts`
Expected: PASS (all 5 tests)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/api/github.ts frontend/src/lib/api/github.test.ts
git commit -m "feat(frontend): add githubApi client with in-memory cache"
```

---

## Task 8: Frontend — Repo and workflow dropdowns in `ProjectPlansAndWorkflowsSettings`

**Files:**
- Modify: `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx`
- Modify: `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx`

This is the largest task. It replaces the `githubRepoName` and `workflowFile` free-text `<input>` elements with `<Select>` dropdowns (with free-text fallback), adds error states, and adds a refresh button. We'll do it in test-first order.

- [ ] **Step 1: Add `projectsApi` and `githubApi` mocks to the test file**

In `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx`, add two new hoisted mocks and vi.mock entries alongside the existing ones (after line 44, the `test-suite-plans` mock):

```ts
const {
  mockGetProject,
  mockListRepos,
  mockListWorkflows,
} = vi.hoisted(() => ({
  mockGetProject: vi.fn(),
  mockListRepos: vi.fn(),
  mockListWorkflows: vi.fn(),
}));

vi.mock('@/lib/api/projects', () => ({
  projectsApi: {
    get: (...args: any[]) => mockGetProject(...args),
  },
}));

vi.mock('@/lib/api/github', () => ({
  githubApi: {
    listRepos: (...args: any[]) => mockListRepos(...args),
    listWorkflows: (...args: any[]) => mockListWorkflows(...args),
    refresh: vi.fn(),
  },
}));
```

In the `beforeEach` block (after line 71, `mockDeleteBambooPlan.mockResolvedValue({});`), add default mocks:

```ts
  mockGetProject.mockResolvedValue({
    data: { id: 5, name: 'Proj', githubRepoOwner: 'my-org' },
  });
  mockListRepos.mockResolvedValue({
    data: [
      { name: 'repo-a', fullName: 'my-org/repo-a', owner: 'my-org', private: false },
      { name: 'repo-b', fullName: 'my-org/repo-b', owner: 'my-org', private: true },
    ],
  });
  mockListWorkflows.mockResolvedValue({
    data: [
      { id: 1, name: 'CI', path: '.github/workflows/ci.yml', state: 'active' },
    ],
  });
```

Also add `Select` component mocks (after the `Dialog` mock, around line 53):

```ts
vi.mock('@/components/ui/Select', () => ({
  Select: ({ children, value, onValueChange, disabled }: any) => (
    <select data-testid="select" value={value} disabled={disabled} onChange={(e) => onValueChange?.(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: ({ children }: any) => <>{children}</>,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
  SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
}));
```

- [ ] **Step 2: Add test — repo dropdown renders options from githubApi.listRepos**

Add this test inside the `describe('ProjectPlansAndWorkflowsSettings', ...)` block:

```ts
  it('renders repository options from githubApi.listRepos', async () => {
    render(<ProjectPlansAndWorkflowsSettings projectId={5} />);

    const selects = await screen.findAllByTestId('select');
    // First select in a workflow row should contain repo-a and repo-b
    const repoSelect = selects.find((s) => (s as HTMLSelectElement).innerHTML.includes('repo-a'));
    expect(repoSelect).toBeTruthy();
    expect((repoSelect as HTMLSelectElement).innerHTML).toContain('my-org/repo-a');
    expect((repoSelect as HTMLSelectElement).innerHTML).toContain('my-org/repo-b');
  });
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx`
Expected: FAIL — the component still renders free-text inputs, no `<select>` with repo options

- [ ] **Step 4: Modify the component — add imports, state, and repo fetch**

In `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx`:

Add imports at the top (after line 9, `import { testSuitePlansApi } ...`):

```ts
import { githubApi } from '@/lib/api/github';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import type { RepoSummary, WorkflowSummary } from '@/types';
```

Add new state variables inside the component (after line 53, `const [deleteDialog, ...`):

```ts
  const [repos, setRepos] = useState<RepoSummary[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [reposError, setReposError] = useState<string | null>(null);
  const [workflowOptions, setWorkflowOptions] = useState<Record<string, WorkflowSummary[]>>({});
  const [workflowsLoadingKey, setWorkflowsLoadingKey] = useState<string | null>(null);
  const [workflowsErrorKey, setWorkflowsErrorKey] = useState<string | null>(null);
  const [manualRepoEntry, setManualRepoEntry] = useState<Record<string, boolean>>({});
  const [manualWorkflowEntry, setManualWorkflowEntry] = useState<Record<string, boolean>>({});
```

Add a derived value for the owner (after `const selectedSuite = ...` on line 56):

```ts
  const hasOwner = !!(project?.githubRepoOwner?.trim());
```

Add a `useEffect` to fetch repos when the owner is available (after the `projectsApi.get` useEffect, around line 89):

```ts
  useEffect(() => {
    if (!project?.githubRepoOwner?.trim()) {
      setRepos([]);
      return;
    }
    let cancelled = false;
    (async () => {
      setReposLoading(true);
      setReposError(null);
      try {
        const res = await githubApi.listRepos(projectId);
        if (!cancelled) setRepos(res.data);
      } catch (e: unknown) {
        if (!cancelled) setReposError(e instanceof Error ? e.message : 'Failed to load repositories.');
      } finally {
        if (!cancelled) setReposLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [projectId, project?.githubRepoOwner]);
```

Add a helper function to fetch workflows for a specific repo (after the repos useEffect):

```ts
  async function fetchWorkflowsForRepo(repoName: string) {
    if (!repoName) return;
    const key = `${projectId}:${repoName}`;
    setWorkflowsLoadingKey(key);
    setWorkflowsErrorKey(null);
    try {
      const res = await githubApi.listWorkflows(projectId, repoName);
      setWorkflowOptions((prev) => ({ ...prev, [key]: res.data }));
    } catch (e: unknown) {
      setWorkflowsErrorKey(key);
    } finally {
      setWorkflowsLoadingKey(null);
    }
  }

  async function handleRefreshRepos() {
    githubApi.refresh();
    setRepos([]);
    setWorkflowOptions({});
    if (project?.githubRepoOwner?.trim()) {
      setReposLoading(true);
      setReposError(null);
      try {
        const res = await githubApi.listRepos(projectId);
        setRepos(res.data);
      } catch (e: unknown) {
        setReposError(e instanceof Error ? e.message : 'Failed to load repositories.');
      } finally {
        setReposLoading(false);
      }
    }
  }
```

- [ ] **Step 5: Replace the `githubRepoName` free-text input in existing workflow rows**

Find the existing workflow row's `githubRepoName` input (around line 435–444):

```tsx
                <input
                  value={workflow.githubRepoName ?? ''}
                  onChange={(e) => {
                    const next = [...workflows];
                    next[idx] = { ...workflow, githubRepoName: e.target.value };
                    setWorkflows(next);
                  }}
                  placeholder="repository-name"
                  className={INPUT_CLASS_NAME}
                />
```

Replace with:

```tsx
                {manualRepoEntry[workflow.id] || reposError || !hasOwner ? (
                  <input
                    value={workflow.githubRepoName ?? ''}
                    onChange={(e) => {
                      const next = [...workflows];
                      next[idx] = { ...workflow, githubRepoName: e.target.value };
                      setWorkflows(next);
                    }}
                    placeholder="repository-name"
                    className={INPUT_CLASS_NAME}
                  />
                ) : (
                  <Select
                    value={workflow.githubRepoName ?? ''}
                    onValueChange={(v) => {
                      const next = [...workflows];
                      next[idx] = { ...workflow, githubRepoName: v };
                      setWorkflows(next);
                      fetchWorkflowsForRepo(v);
                    }}
                    disabled={reposLoading}
                  >
                    <SelectTrigger className={INPUT_CLASS_NAME}>
                      <SelectValue placeholder="Select repository…" />
                    </SelectTrigger>
                    <SelectContent>
                      {repos.map((r) => (
                        <SelectItem key={r.fullName} value={r.name}>{r.fullName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
```

- [ ] **Step 6: Replace the `workflowFile` free-text input in existing workflow rows**

Find the existing workflow row's `workflowFile` input (around line 425–434):

```tsx
                <input
                  value={workflow.workflowFile}
                  onChange={(e) => {
                    const next = [...workflows];
                    next[idx] = { ...workflow, workflowFile: e.target.value };
                    setWorkflows(next);
                  }}
                  placeholder=".github/workflows/run-tests.yml"
                  className={INPUT_CLASS_NAME}
                />
```

Replace with:

```tsx
                {manualWorkflowEntry[workflow.id] || !workflow.githubRepoName ? (
                  <input
                    value={workflow.workflowFile}
                    onChange={(e) => {
                      const next = [...workflows];
                      next[idx] = { ...workflow, workflowFile: e.target.value };
                      setWorkflows(next);
                    }}
                    placeholder=".github/workflows/run-tests.yml"
                    className={INPUT_CLASS_NAME}
                  />
                ) : (
                  <Select
                    value={workflow.workflowFile}
                    onValueChange={(v) => {
                      const next = [...workflows];
                      next[idx] = { ...workflow, workflowFile: v };
                      setWorkflows(next);
                    }}
                    disabled={workflowsLoadingKey === `${projectId}:${workflow.githubRepoName}`}
                  >
                    <SelectTrigger className={INPUT_CLASS_NAME}>
                      <SelectValue placeholder="Select workflow file…" />
                    </SelectTrigger>
                    <SelectContent>
                      {(workflowOptions[`${projectId}:${workflow.githubRepoName}`] ?? []).map((w) => (
                        <SelectItem key={w.path} value={w.path}>{w.name} ({w.path})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
```

- [ ] **Step 7: Replace the same two inputs in the "Add workflow" section**

Find the "Add workflow" section's inputs (around lines 496–507) and apply the same pattern: replace the `workflowFile` free-text input with a `<Select>` (conditionally rendered, falling back to free-text when no repo is chosen) and replace the `githubRepoName` free-text input with a `<Select>` (conditionally rendered, falling back to free-text on error/no-owner).

For the "Add workflow" row, since there's no `workflow.id`, use a stable key like `'new'` for the `manualRepoEntry`/`manualWorkflowEntry` maps.

```tsx
                {manualRepoEntry['new'] || reposError || !hasOwner ? (
                  <input
                    value={newWorkflow.githubRepoName}
                    onChange={(e) => setNewWorkflow((current) => ({ ...current, githubRepoName: e.target.value }))}
                    placeholder="repository-name"
                    className={INPUT_CLASS_NAME}
                  />
                ) : (
                  <Select
                    value={newWorkflow.githubRepoName}
                    onValueChange={(v) => {
                      setNewWorkflow((current) => ({ ...current, githubRepoName: v }));
                      fetchWorkflowsForRepo(v);
                    }}
                    disabled={reposLoading}
                  >
                    <SelectTrigger className={INPUT_CLASS_NAME}>
                      <SelectValue placeholder="Select repository…" />
                    </SelectTrigger>
                    <SelectContent>
                      {repos.map((r) => (
                        <SelectItem key={r.fullName} value={r.name}>{r.fullName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
```

And for the workflow file in the "Add workflow" row:

```tsx
                {manualWorkflowEntry['new'] || !newWorkflow.githubRepoName ? (
                  <input
                    value={newWorkflow.workflowFile}
                    onChange={(e) => setNewWorkflow((current) => ({ ...current, workflowFile: e.target.value }))}
                    placeholder="run-tests.yml"
                    className={INPUT_CLASS_NAME}
                  />
                ) : (
                  <Select
                    value={newWorkflow.workflowFile}
                    onValueChange={(v) => setNewWorkflow((current) => ({ ...current, workflowFile: v }))}
                    disabled={workflowsLoadingKey === `${projectId}:${newWorkflow.githubRepoName}`}
                  >
                    <SelectTrigger className={INPUT_CLASS_NAME}>
                      <SelectValue placeholder="Select workflow file…" />
                    </SelectTrigger>
                    <SelectContent>
                      {(workflowOptions[`${projectId}:${newWorkflow.githubRepoName}`] ?? []).map((w) => (
                        <SelectItem key={w.path} value={w.path}>{w.name} ({w.path})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
```

- [ ] **Step 8: Add inline error states and refresh button**

In the "GitHub Workflows" section (after the section heading `<h3>...</h3>` around line 406), add a refresh button and error display:

```tsx
        <div className="mb-4 mt-1 flex items-center justify-between">
          <p className="text-[var(--body-sm)] text-[var(--muted)]">
            These map to workflow files used when dispatching automated GitHub runs.
          </p>
          <Button type="button" variant="secondary" size="xs" onClick={handleRefreshRepos} disabled={reposLoading}>
            {reposLoading ? 'Loading…' : 'Refresh'}
          </Button>
        </div>

        {reposError && (
          <p className="mb-4 text-[var(--caption)] text-[var(--semantic-error)]" role="alert">
            {reposError}{' '}
            <button type="button" className="underline" onClick={handleRefreshRepos}>Retry</button>
          </p>
        )}

        {!hasOwner && (
          <p className="mb-4 text-[var(--caption)] text-[var(--muted)]">
            Save the GitHub owner above first to enable repository selection.
          </p>
        )}
```

- [ ] **Step 9: Run the new test to verify it passes**

Run: `npx vitest run frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx`
Expected: PASS — the repo dropdown renders options from the mocked `githubApi.listRepos`

- [ ] **Step 10: Run all frontend tests to check for regressions**

Run: `npm run test:frontend`
Expected: PASS — all existing tests still pass (some may need minor adjustments if they asserted on free-text inputs that are now dropdowns; fix by updating assertions to use the `Select` mock's `<select>` element)

If the existing test `'uses canonical input styling for editable workflow fields'` (line 108) fails because `workflowFile` is now a `<Select>` instead of an `<input>`, update it to assert on the `workflowName` input (which is still a free-text `<input>`) or adjust to find the `<select>` element.

- [ ] **Step 11: Run typecheck**

Run: `npm run typecheck`
Expected: PASS

- [ ] **Step 12: Commit**

```bash
git add frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx
git commit -m "feat(frontend): replace free-text repo and workflow inputs with GitHub-populated dropdowns"
```

---

## Task 9: Final verification

- [ ] **Step 1: Run full typecheck**

Run: `npm run typecheck`
Expected: PASS (backend, frontend, shared, mcp-server all typecheck cleanly)

- [ ] **Step 2: Run all backend tests**

Run: `npm run test:backend`
Expected: PASS

- [ ] **Step 3: Run all frontend tests**

Run: `npm run test:frontend`
Expected: PASS

- [ ] **Step 4: Manual smoke test (if local environment is running)**

1. Start the dev environment: `npm run dev`
2. Navigate to a project's Settings → Plans & Workflows page
3. Verify the repo dropdown populates with repos from the configured owner
4. Select a repo and verify the workflow dropdown populates
5. Verify the "Refresh" button clears and re-fetches
6. Verify that clearing the GitHub PAT in Settings → Integrations causes the dropdown to show the fallback free-text input

- [ ] **Step 5: Commit any final fixes**

If any tests or typecheck issues were found and fixed in steps 1–3, commit them:

```bash
git add -A
git commit -m "fix: address typecheck and test issues from github discovery feature"
```

---

## Out of scope (per spec)

- Backend caching of repo/workflow lists
- GitHub branches dropdown for `defaultBranch`
- Listing repos across all owners the PAT can see
- Shared repo picker at the section level
- E2E coverage of the Plans & Workflows page
- OAuth/GitHub App flow
