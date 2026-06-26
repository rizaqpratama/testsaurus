# GitHub Repo & Workflow Discovery — Plans & Workflows

**Date:** 2026-06-22
**Status:** Draft (awaiting user review)
**Scope:** Backend (new `github` module) + Frontend (Plans & Workflows page)

## Goal

Replace the free-text `githubRepoName` and `workflowFile` inputs on the Project Plans & Workflows settings page with dropdowns populated from the GitHub REST API, using the user's saved PAT and the project's configured `githubRepoOwner`. Free-text entry remains as a fallback for error and edge cases.

## Background

Today, configuring a GitHub workflow mapping is entirely manual:

- The user saves a GitHub Personal Access Token in Settings → Integrations (`frontend/src/components/settings/GithubSettingsForm.tsx`). It is stored encrypted as `users.githubToken` and decrypted by `UsersService.resolveGithubToken(userId)` (`backend/src/users/users.service.ts:380`).
- The user types a `githubRepoOwner` (free-text org/user login) on the Plans & Workflows page, saved to `projects.githubRepoOwner`.
- Per workflow row, the user types `githubRepoName`, `workflowFile` (e.g. `.github/workflows/run-tests.yml`), and `defaultBranch`. These are stored on `test_suite_workflows`.
- At dispatch time, `TestRunsService` decrypts the PAT, builds headers via a `private githubHeaders(token)` helper (`backend/src/test-runs/test-runs.service.ts:1540`), and POSTs to `https://api.github.com/repos/{owner}/{repo}/actions/workflows/{path}/dispatches` (`test-runs.service.ts:901`).

Typing repo names and workflow file paths by hand is error-prone: typos cause dispatch failures, and the user has no way to see what workflows actually exist in a repo without opening GitHub in another tab.

## Approach (chosen: A — new `github` module + per-workflow dropdowns)

- **A. New `github` module + per-workflow dropdowns with free-text fallback (chosen).** A dedicated backend module owns all GitHub REST API plumbing and exposes two project-scoped read endpoints. The frontend swaps the two free-text inputs on each workflow row for `<Select>` dropdowns populated from those endpoints, with a free-text fallback retained for error/edge cases. Caching is frontend in-memory only.
- **B. Extend `test-suites` module.** Rejected — couples GitHub API calls to the test-suites domain; the repo list is project/user-scoped, not suite-scoped, and `githubHeaders` stays duplicated.
- **C. Extend `projects` module.** Rejected — `ProjectsController` is currently tiny and super-admin-gated for writes; mixing in user-scoped read endpoints muddies it, and `githubHeaders` still duplicated.

A dedicated module matches how the codebase already separates concerns (`jira`, `cucumber-import`, `product-knowledge`, etc. are each their own module) and gives the shared `githubHeaders`/`ghFetch` helper a natural home so `TestRunsService` can import it instead of redefining it.

## Decisions (from brainstorming)

1. **Repo list scope:** owner-filtered — `GET /user/repos?per_page=100&affiliation=owner,collaborator`, filtered to `owner.login === projects.githubRepoOwner`. Single API call; honours the owner the user already configured; private repos work via the PAT.
2. **Picker placement:** per-workflow row. Matches the existing data model (each `TestSuiteWorkflow` row has its own `githubRepoName`); smallest change that removes the typing burden.
3. **Workflow file source:** live `GET /repos/{owner}/{repo}/actions/workflows`. Canonical GitHub endpoint; returns `path` (stored in `workflowFile`) and `name` (display label). PAT already needs `actions:read` for dispatch.
4. **Caching:** frontend in-memory only, keyed by `projectId` (repos) and `projectId+repoName` (workflows), cleared on page reload or a manual "Refresh" button. No backend cache. The Plans & Workflows page is low-traffic; promote to backend cache later if rate limits bite.
5. **Error / not-configured states:** graceful inline states with free-text fallback always available:
   - No PAT → dropdown disabled, helper text with link to Settings → Integrations, free-text fallback available.
   - No owner → dropdown disabled, helper text "Save the GitHub owner above first".
   - API error (401/403/404/rate limit) → dropdown disabled showing the backend's error message + Retry button, free-text fallback available.
   - Empty result → dropdown enabled with a single disabled "No repositories found for this owner" item.

## Design — Backend

### New `github` module

Location: `backend/src/github/`.

#### `github.module.ts`

Imports `UsersModule` and `ProjectsModule` (for `ProjectsService`/Project repo access). Declares `GithubService` and `GithubController`. Added to `AppModule`'s imports.

#### `github.controller.ts`

```ts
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

Both endpoints reuse the existing `READ_FOLDERS` scope — the same scope the Plans & Workflows page already uses to list and create workflow mappings (`backend/src/test-suites/test-suites.controller.ts:70`, `:79`). No new scope enum values.

#### `github.service.ts`

```ts
@Injectable()
export class GithubService {
  constructor(
    private readonly usersService: UsersService,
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

  async listRepos(projectId: number, userId: number): Promise<RepoSummary[]> {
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

  async listWorkflows(projectId: number, repoName: string, userId: number): Promise<WorkflowSummary[]> {
    const { owner, token } = await this.resolve(projectId, userId);
    const res = await this.ghFetch(
      token,
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/actions/workflows`,
    );
    const data = (await res.json()) as { workflows?: Array<{ id: number; name: string; path: string; state: string }> };
    return (data.workflows ?? []).map((w) => ({ id: w.id, name: w.name, path: w.path, state: w.state }));
  }

  private async resolve(
    projectId: number,
    userId: number,
  ): Promise<{ owner: string; token: string }> {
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

#### `dto/list-workflows.dto.ts`

```ts
import { IsNotEmpty, IsString } from 'class-validator';

export class ListWorkflowsDto {
  @IsString()
  @IsNotEmpty()
  repoName: string;
}
```

#### Response shapes (envelope-wrapped by the global `TransformInterceptor`)

```ts
interface RepoSummary {
  name: string;       // e.g. "testsaurus"
  fullName: string;   // e.g. "my-org/testsaurus"
  owner: string;      // e.g. "my-org"
  private: boolean;
}

interface WorkflowSummary {
  id: number;
  name: string;       // GitHub workflow name (from YAML `name:`)
  path: string;       // e.g. ".github/workflows/run-tests.yml"
  state: string;      // "active" | "disabled_manually" | ...
}
```

These types are declared canonically in `shared/src/index.ts` (which `frontend/src/types/index.ts` re-exports as `@testsaurus/shared` — the same pattern used by `TestSuiteWorkflow` at `shared/src/index.ts:27`). The backend's `GithubService` returns plain objects that the global `TransformInterceptor` wraps in the `{ data, meta }` envelope; no backend-side DTO class is needed for the response.

### Refactor: shared `githubHeaders`

`TestRunsService.githubHeaders` (`backend/src/test-runs/test-runs.service.ts:1540`) is deleted. `TestRunsService` injects `GithubService` and calls `this.githubService.headers(token)` at the three existing call sites:

- `test-runs.service.ts:904` (workflow dispatch)
- `test-runs.service.ts:1525` (check-runs create/update)
- `test-runs.service.ts:1558` (`findLatestGithubRun`)

`TestRunsModule` adds `GithubModule` to its imports. No behavior change — the header object is identical.

### No DB changes, no migrations, no new scopes.

## Design — Frontend

### New API client: `frontend/src/lib/api/github.ts`

```ts
import { api } from './client';
import type { ApiResponse, RepoSummary, WorkflowSummary } from '@/types';

export const githubApi = {
  listRepos: (projectId: number) =>
    api.get<ApiResponse<RepoSummary[]>>(`/projects/${projectId}/github/repos`),

  listWorkflows: (projectId: number, repoName: string) =>
    api.get<ApiResponse<WorkflowSummary[]>>(
      `/projects/${projectId}/github/workflows`,
      { params: { repoName } },
    ),
};
```

Mirror the shape of `frontend/src/lib/api/test-suite-plans.ts`. Add a matching `github.test.ts` asserting URLs and the `repoName` query param.

### New types

Add `RepoSummary` and `WorkflowSummary` to `shared/src/index.ts` (canonically) and `shared/src/index.d.ts` (the parallel declaration file that mirrors `index.ts` — existing pattern, see `TestSuiteWorkflow` at `shared/src/index.ts:27` and `shared/src/index.d.ts:30`). The frontend imports them via `@testsaurus/shared` through `frontend/src/types/index.ts`.

### In-memory cache

A module-level cache in `frontend/src/lib/api/github.ts` (or a small `useGithubRepos` hook colocated with the component):

```ts
const repoCache = new Map<number, { repos: RepoSummary[]; fetchedAt: number }>();
const workflowCache = new Map<string, { workflows: WorkflowSummary[]; fetchedAt: number }>();

export const githubApi = {
  listRepos: async (projectId: number) => {
    const hit = repoCache.get(projectId);
    if (hit) return { data: hit.repos } as ApiResponse<RepoSummary[]>;
    const res = await api.get<ApiResponse<RepoSummary[]>>(`/projects/${projectId}/github/repos`);
    repoCache.set(projectId, { repos: res.data, fetchedAt: Date.now() });
    return res;
  },
  listWorkflows: async (projectId: number, repoName: string) => {
    const key = `${projectId}:${repoName}`;
    const hit = workflowCache.get(key);
    if (hit) return { data: hit.workflows } as ApiResponse<WorkflowSummary[]>;
    const res = await api.get<ApiResponse<WorkflowSummary[]>>(`/projects/${projectId}/github/workflows`, { params: { repoName } });
    workflowCache.set(key, { workflows: res.data, fetchedAt: Date.now() });
    return res;
  },
  refresh: () => { repoCache.clear(); workflowCache.clear(); },
};
```

Cleared by the "Refresh" button on the page or naturally on page reload.

### Modified component: `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx`

The existing page (`frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx`) already loads `project.githubRepoOwner`, `suites`, and per-suite `workflows`. The changes:

1. **Fetch repos** when `project.githubRepoOwner` is non-empty — add a `useEffect` keyed on `project?.githubRepoOwner`. State: `const [repos, setRepos] = useState<RepoSummary[]>([]); const [reposLoading, setReposLoading] = useState(false); const [reposError, setReposError] = useState<string | null>(null);`

2. **For each workflow row** (existing rows at `:412`–`:485` and the "Add workflow" row at `:487`+), replace:

   - The `githubRepoName` free-text `<input>` (`:435`–`:444` and `:502`+) with a `<Select>`:
     ```tsx
     <Select
       value={workflow.githubRepoName ?? ''}
       onValueChange={(v) => { /* update workflow.githubRepoName; trigger workflow fetch */ }}
       disabled={reposLoading || !!reposError || !hasOwner}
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
     ```
     The stored value is `repo.name` (matches the existing `githubRepoName` column semantics — the owner is already stored on the project).

   - The `workflowFile` free-text `<input>` (`:425`–`:434` and `:496`+) with a `<Select>` populated by `githubApi.listWorkflows(projectId, repoName)` when the row's `githubRepoName` is set:
     ```tsx
     <Select
       value={workflow.workflowFile ?? ''}
       onValueChange={(v) => { /* update workflow.workflowFile */ }}
       disabled={!workflow.githubRepoName || workflowsLoading || !!workflowsError}
     >
       <SelectTrigger className={INPUT_CLASS_NAME}>
         <SelectValue placeholder="Select workflow file…" />
       </SelectTrigger>
       <SelectContent>
         {rowWorkflows.map((w) => (
           <SelectItem key={w.path} value={w.path}>{w.name} ({w.path})</SelectItem>
         ))}
       </SelectContent>
     </Select>
     ```
     The stored value is `w.path` (e.g. `.github/workflows/run-tests.yml`), exactly what `workflowFile` already stores and what the dispatch endpoint expects.

3. **Free-text fallback** — below each dropdown, a small "Enter manually" link toggles a free-text `<input>` (the old UI). Shown automatically when the dropdown is disabled (no PAT, no owner, API error). This keeps power users unblocked and preserves backward compatibility for users whose PAT lacks `actions:read` or who hit transient failures. When the dropdown is used, the fallback is hidden.

4. **`defaultBranch` stays free-text.** GitHub branches list is a separate API and was explicitly out of scope (Q3).

5. **Refresh button** — a small icon-only button in the GitHub Workflows section header (`:406`), calls `githubApi.refresh()` then re-fetches repos. Clears the in-memory cache for both repos and workflows.

6. **Inline error states**:
   - **No PAT** (detected via a new `usersApi.getMe()` check for `hasGithubToken`, or by surfacing the backend's `BadRequestException` message from the first `listRepos` call): dropdown disabled, helper text "Add a GitHub PAT in [Settings → Integrations](/settings/integrations) to list repos", free-text fallback visible.
   - **No owner**: dropdown disabled, helper text "Save the GitHub owner above first".
   - **API error**: dropdown disabled, render `reposError`/`workflowsError` inline + a "Retry" button that re-runs the fetch.
   - **Empty**: dropdown enabled with a single disabled `<SelectItem>` "No repositories found for this owner".

### `TestRunForm.tsx` — no changes

`frontend/src/components/test-runs/TestRunForm.tsx:370` already reads the saved `TestSuiteWorkflow` rows via `testSuitePlansApi.listWorkflows` and renders them in a `<Select>`. The saved `githubRepoName`/`workflowFile` are now picked from real GitHub data, but the run form's data flow is unchanged.

## Testing & verification

### Backend

- `backend/src/github/github.service.spec.ts` — mock `globalThis.fetch` and `UsersService.resolveGithubToken` / `projectRepo.findOne`:
  - `listRepos` filters to configured owner, maps `name`/`fullName`/`owner`/`private` correctly
  - `listRepos` throws `BadRequestException` when PAT missing
  - `listRepos` throws `BadRequestException` when owner missing
  - `listRepos` throws `UnauthorizedException` on GitHub 401
  - `listRepos` throws `UnauthorizedException` on GitHub 403 (non-rate-limit)
  - `listRepos` throws `TooManyRequestsException` on GitHub 403 with rate-limit body
  - `listRepos` returns `[]` on empty result
  - `listWorkflows` maps `id`/`name`/`path`/`state` correctly
  - `listWorkflows` throws `NotFoundException` on GitHub 404
  - `listWorkflows` returns `[]` when `workflows` array is absent
- `backend/src/github/github.controller.spec.ts` — assert both routes are wired and `@RequireScope(READ_FOLDERS)` is applied (mirror `test-suites.controller.spec.ts`).
- Update `backend/src/test-runs/test-runs.service.spec.ts` — the three call sites that used the old private `githubHeaders` now go through the injected `GithubService.headers`; update mocks to provide `GithubService`.
- **Live verification:** `npm run test:backend` and `npm run typecheck`.

### Frontend

- `frontend/src/lib/api/github.test.ts` — mirror `test-suite-plans.test.ts`:
  - `listRepos` calls `GET /projects/:id/github/repos`
  - `listWorkflows` calls `GET /projects/:id/github/workflows` with `repoName` as a query param
  - In-memory cache returns cached data on second call without re-fetching
  - `refresh()` clears both caches
- `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx` — extend the existing test file:
  - Repo dropdown renders options from mocked `githubApi.listRepos`
  - Selecting a repo triggers `githubApi.listWorkflows` and populates the workflow dropdown
  - No-PAT state shows disabled dropdown + helper text + free-text fallback
  - No-owner state shows disabled dropdown + "Save the GitHub owner above first"
  - API error state shows error message + Retry button
  - Free-text fallback writes to `githubRepoName`/`workflowFile` on save
  - Refresh button clears the cache and re-fetches
- **Live Verification:** `npm run test:frontend` and `npm run typecheck`.

### E2E

No E2E changes for v1. The Plans & Workflows page isn't covered by the current Playwright harness (the smoke spec is skipped per AGENTS.md), and adding a GitHub-API-mocking layer in the E2E stack is out of scope.

## Files touched

### New

- `backend/src/github/github.module.ts`
- `backend/src/github/github.controller.ts`
- `backend/src/github/github.service.ts`
- `backend/src/github/dto/list-workflows.dto.ts`
- `backend/src/github/github.service.spec.ts`
- `backend/src/github/github.controller.spec.ts`
- `frontend/src/lib/api/github.ts`
- `frontend/src/lib/api/github.test.ts`

### Modified

- `backend/src/app.module.ts` — register `GithubModule`
- `backend/src/test-runs/test-runs.service.ts` — delete `githubHeaders`, inject `GithubService`, call `githubService.headers(token)` at `:904`, `:1525`, `:1558`
- `backend/src/test-runs/test-runs.module.ts` — import `GithubModule`
- `backend/src/test-runs/test-runs.service.spec.ts` — update mocks for `GithubService`
- `frontend/src/types/index.ts` (re-export only — no change needed) and `shared/src/index.ts` + `shared/src/index.d.ts` — add `RepoSummary`, `WorkflowSummary`
- `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx` — swap two free-text inputs per row for `<Select>` dropdowns + free-text fallback + Refresh button + inline error states
- `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx` — extend with the new dropdown/error/fallback cases

### Unchanged

- `frontend/src/components/test-runs/TestRunForm.tsx` — already uses a `<Select>` over saved workflow rows
- `frontend/src/components/settings/GithubSettingsForm.tsx` — PAT save flow unchanged
- DB schema, migrations, scopes

## Out of scope

- Backend caching of repo/workflow lists (promote later if rate limits bite)
- GitHub branches dropdown for `defaultBranch` (separate API, not requested)
- Listing repos across all owners the PAT can see (Q1 chose owner-filtered)
- Shared repo picker at the section level (Q2 chose per-workflow)
- E2E coverage of the Plans & Workflows page
- OAuth/GitHub App flow (the project already chose PAT-based auth; `githubInstallationId` was dropped in migration `1760600000001`)
