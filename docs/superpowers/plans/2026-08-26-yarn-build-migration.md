# Yarn Build Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Yarn the only dependency and build package manager for Testsaurus's root workspaces and standalone E2E harness.

**Architecture:** The root workspace retains compatible `workspaces` metadata, but Corepack resolves the pinned Yarn release in `packageManager`. Yarn uses the `node-modules` linker for compatibility with the existing Next.js, NestJS, Turbo, Docker, and tooling assumptions. The E2E harness remains independent from root workspaces and gets its own Yarn lockfile.

**Tech Stack:** Node.js 24+, Corepack, Yarn 4, Turbo, GitHub Actions, Docker, Playwright.

**Spec:** `docs/superpowers/specs/2026-08-26-yarn-build-migration-design.md`

## Global Constraints

- Pin the exact Yarn version in `package.json` through `packageManager`.
- Commit `yarn.lock` files and remove every `package-lock.json`.
- Use `nodeLinker: node-modules`; do not introduce Plug'n'Play in this migration.
- CI and Docker installs must fail on lockfile drift with `yarn install --immutable`.
- Do not change application dependencies, application source behavior, environment variables, or historical plan documents.
- Preserve unrelated worktree changes.

---

### Task 1: Establish Yarn metadata and workspace command contract

**Files:**
- Create: `.yarnrc.yml`
- Create: `yarn.lock`
- Create: `e2e/yarn.lock`
- Modify: `package.json:5-28`
- Modify: `e2e/package.json:1-18`
- Delete: `package-lock.json`
- Delete: `e2e/package-lock.json`

**Interfaces:**
- Consumes: the existing root workspace list and package scripts.
- Produces: `yarn <root-script>` and `yarn workspace <workspace> <script>` commands that callers can use without npm.

- [ ] **Step 1: Write the failing package-manager contract test**

Create a temporary PowerShell assertion that fails against the current tree because it still declares npm and has `package-lock.json`:

```powershell
$root = Get-Content package.json -Raw | ConvertFrom-Json
if ($root.packageManager -notmatch '^yarn@') { throw 'packageManager must pin Yarn' }
if (Test-Path package-lock.json) { throw 'Root npm lockfile must not exist' }
if (-not (Test-Path yarn.lock)) { throw 'Root Yarn lockfile must exist' }
```

- [ ] **Step 2: Run test to verify it fails**

Run: the Step 1 assertion.

Expected: FAIL with `packageManager must pin Yarn`.

- [ ] **Step 3: Implement Yarn configuration and root workspace commands**

Set `packageManager` to the exact Yarn 4 version selected by Corepack. Add:

```yaml
# .yarnrc.yml
nodeLinker: node-modules
```

Replace every root npm workspace invocation with Yarn equivalents:

```json
"dev:backend": "yarn workspace backend start:dev",
"build:frontend": "yarn workspace frontend build",
"typecheck": "yarn workspace backend typecheck && yarn workspace frontend typecheck && yarn workspace shared typecheck && yarn workspace mcp-server typecheck"
```

Generate matching lockfiles without dependency upgrades:

```powershell
corepack enable
corepack use yarn@stable
yarn install
Push-Location e2e
yarn install
Pop-Location
```

Delete the root and E2E npm lockfiles after their matching Yarn lockfiles exist.

- [ ] **Step 4: Run tests to verify the package-manager contract**

Run:

```powershell
yarn install --immutable
Push-Location e2e
yarn install --immutable
Pop-Location
```

Expected: PASS; neither command changes its lockfile.

- [ ] **Step 5: Commit**

```bash
git add package.json .yarnrc.yml yarn.lock e2e/package.json e2e/yarn.lock
git add -u -- package-lock.json e2e/package-lock.json
git commit -m "build: migrate workspace dependencies to Yarn"
```

### Task 2: Convert CI and Docker dependency/build stages

**Files:**
- Modify: `.github/workflows/build_and_test.yml:23-31`
- Modify: `backend/Dockerfile:3-30`
- Modify: `frontend/Dockerfile:3-24`
- Modify: `fumadocs/Dockerfile:1-19`

**Interfaces:**
- Consumes: pinned Yarn and root `yarn.lock` from Task 1.
- Produces: CI and container builds that install dependencies immutably and invoke existing scripts through Yarn.

- [ ] **Step 1: Write the failing static build-contract test**

Create a temporary assertion that fails while Dockerfiles and CI invoke npm:

```powershell
$files = @('.github/workflows/build_and_test.yml', 'backend/Dockerfile', 'frontend/Dockerfile', 'fumadocs/Dockerfile')
$npmCalls = $files | ForEach-Object { Select-String -Path $_ -Pattern '\bnpm (ci|install|run|test)\b' }
if ($npmCalls) { throw 'Build surfaces must not invoke npm' }
if (-not (Select-String -Path '.github/workflows/build_and_test.yml' -Pattern "cache: 'yarn'")) { throw 'CI must cache Yarn' }
```

- [ ] **Step 2: Run test to verify it fails**

Run: the Step 1 assertion.

Expected: FAIL with `Build surfaces must not invoke npm`.

- [ ] **Step 3: Implement Corepack and immutable build commands**

In GitHub Actions, configure `actions/setup-node` with `cache: 'yarn'`, add `corepack enable`, then use:

```yaml
- run: yarn install --immutable
- run: yarn build
- run: yarn test
```

For every Docker builder stage, copy `package.json`, `yarn.lock`, and `.yarnrc.yml` before workspace manifests. Enable Corepack, run `yarn install --immutable`, then invoke workspace builds with `yarn workspace <name> build`.

For the backend production stage, use:

```dockerfile
RUN corepack enable && yarn workspaces focus --production backend
```

Retain compiled-output copies and the Node runtime commands. Update Fumadocs's runtime command to `CMD ["yarn", "start"]`.

- [ ] **Step 4: Run tests to verify static contract and container builds**

Run:

```powershell
docker build -f backend/Dockerfile -t testsaurus-backend-yarn .
docker build -f frontend/Dockerfile -t testsaurus-frontend-yarn .
docker build -f fumadocs/Dockerfile -t testsaurus-fumadocs-yarn .
```

Expected: static check passes and each image builds successfully with immutable Yarn installs.

- [ ] **Step 5: Commit**

```bash
git add .github/workflows/build_and_test.yml backend/Dockerfile frontend/Dockerfile fumadocs/Dockerfile
git commit -m "build: use Yarn in CI and Docker"
```

### Task 3: Update current contributor and tooling documentation

**Files:**
- Modify: `README.md:9,41-63`
- Modify: `docs/intro.md:10-17`
- Modify: `docs/infrastructure.md:188-195`
- Modify: `mcp-server/README.md:26-39`
- Modify: `backend/scripts/fetch-spec.mjs:25`

**Interfaces:**
- Consumes: Yarn commands and E2E lockfile from Task 1.
- Produces: current documentation that gives contributors executable Yarn commands.

- [ ] **Step 1: Write the failing current-documentation test**

Create a temporary assertion that excludes historical `docs/superpowers/plans/` and `docs/superpowers/specs/` records:

```powershell
$files = @('README.md','docs/intro.md','docs/infrastructure.md','mcp-server/README.md','backend/scripts/fetch-spec.mjs')
$stale = $files | ForEach-Object { Select-String -Path $_ -Pattern '\bnpm (install|run|test)\b' }
if ($stale) { throw 'Current contributor material still instructs npm' }
```

- [ ] **Step 2: Run test to verify it fails**

Run: the Step 1 assertion.

Expected: FAIL with `Current contributor material still instructs npm`.

- [ ] **Step 3: Implement current-documentation updates**

Update stack descriptions to `Yarn workspaces + Turbo`. Use `yarn dev`, `yarn build`, `yarn test`, `yarn typecheck`, and `yarn install --immutable`. For E2E, use `yarn install --immutable`, `yarn install:browsers`, `yarn test`, and `yarn test:ci`. Use `yarn workspace @testsaurus/mcp-server build` and `start` in the MCP README. Update the backend OpenAPI failure hint to `yarn dev:backend`.

- [ ] **Step 4: Run tests to verify documentation and workspace behavior**

Run:

```powershell
yarn build
yarn test
yarn typecheck
```

Expected: documentation assertion passes. Record any pre-existing build, test, or typecheck failures separately from migration-caused failures.

- [ ] **Step 5: Commit**

```bash
git add README.md docs/intro.md docs/infrastructure.md mcp-server/README.md backend/scripts/fetch-spec.mjs
git commit -m "docs: document Yarn development workflow"
```

## Plan Review

- Spec coverage: Tasks 1-3 cover package metadata and lockfiles, workspace scripts, CI, all Dockerfiles, E2E, current docs, and verification.
- Placeholder scan: every task includes commands and expected results.
- Type consistency: workspace names match `package.json`; E2E remains outside root workspaces.

