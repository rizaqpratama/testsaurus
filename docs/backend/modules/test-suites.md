# Test Suites Module

**Path**: `backend/src/test-suites/`  
**Controller**: `TestSuitesController`  
**Service**: `TestSuitesService`  
**Entities**: `TestSuite`, `TestSuiteWorkflow`, `TestSuiteBambooPlan`

---

## Overview

Groups folders into test suites within a project. Supports GitHub App integration (OAuth install flow, repo/branch/workflow validation), Bamboo plan links, and GitHub Actions workflow tracking.

---

## Entity Schema

```ts
@Entity('test_suites')
class TestSuite {
  id: number
  name: string
  description: string | null
  projectId: number
  folders: Folder[]
  position: number
  isDefault: boolean
  githubInstallationId: string | null
  githubRepoUrl: string | null
  githubRepoOwner: string | null
  githubRepoName: string | null
  defaultBranch: string | null
  workflowFile: string | null
  bambooPlanUrl: string | null
  bambooBuildUrl: string | null
  bitbucketUrl: string | null
  createdAt: Date
  updatedAt: Date
}

@Entity('test_suite_workflows')
class TestSuiteWorkflow {
  id: number
  suiteId: number
  name: string
  workflowFile: string
  isDefault: boolean
  createdAt: Date
  updatedAt: Date
}

@Entity('test_suite_bamboo_plans')
class TestSuiteBambooPlan {
  id: number
  suiteId: number
  name: string
  planKey: string
  planUrl: string | null
  buildUrl: string | null
  isDefault: boolean
  createdAt: Date
  updatedAt: Date
}
```

---

## API Endpoints

| Method | Path | Scope | Description |
|---|---|---|---|
| `GET` | `/projects/:projectId/test-suites` | `READ_FOLDERS` | List suites ordered by position |
| `GET` | `/projects/:projectId/test-suites/:id` | `READ_FOLDERS` | Get single suite |
| `POST` | `/projects/:projectId/test-suites` | `WRITE_FOLDERS` | Create suite |
| `PATCH` | `/projects/:projectId/test-suites/:id` | `WRITE_FOLDERS` | Update suite |
| `DELETE` | `/projects/:projectId/test-suites/:id` | `DELETE_FOLDERS` | Delete suite (not default, not containing folders) |
| `POST` | `/projects/:projectId/test-suites/:id/github/connect/start` | `WRITE_FOLDERS` | Start GitHub App install flow |
| `POST` | `/projects/:projectId/test-suites/:id/github/connect/complete` | `WRITE_FOLDERS` | Complete install with state + installationId |
| `POST` | `/projects/:projectId/test-suites/:id/github/validate` | `WRITE_FOLDERS` | Validate repo/branch/workfile accessibility |
| `POST` | `/projects/:projectId/test-suites/:id/github/disconnect` | `WRITE_FOLDERS` | Clear GitHub connection fields |
| `GET` | `/projects/:projectId/test-suites/:id/workflows` | `READ_FOLDERS` | List workflow mappings |
| `POST` | `/projects/:projectId/test-suites/:id/workflows` | `WRITE_FOLDERS` | Add workflow mapping |
| `PATCH` | `/projects/:projectId/test-suites/:id/workflows/:workflowId` | `WRITE_FOLDERS` | Update workflow mapping |
| `DELETE` | `/projects/:projectId/test-suites/:id/workflows/:workflowId` | `DELETE_FOLDERS` | Remove workflow mapping |
| `GET` | `/projects/:projectId/test-suites/:id/bamboo-plans` | `READ_FOLDERS` | List Bamboo plan mappings |
| `POST` | `/projects/:projectId/test-suites/:id/bamboo-plans` | `WRITE_FOLDERS` | Add Bamboo plan mapping |
| `PATCH` | `/projects/:projectId/test-suites/:id/bamboo-plans/:planId` | `WRITE_FOLDERS` | Update Bamboo plan mapping |
| `DELETE` | `/projects/:projectId/test-suites/:id/bamboo-plans/:planId` | `DELETE_FOLDERS` | Remove Bamboo plan mapping |

---

## Service Logic

### `createDefault(projectId)`
- Auto-creates a default suite named "Default TestSuite" with `isDefault = true`.
- Used during project bootstrap.

### GitHub Connect Flow
- `startGithubConnect`: generates a random 24-byte hex `state`, stores it in-memory with 10-minute expiry, returns GitHub Apps install URL.
- `completeGithubConnect`: validates state, actor match, and persists `installationId`, repo owner/name, URL, branch, and workflow file.
- `validateGithubConfig`: creates an installation token via JWT (RS256), validates repo, branch, and workflow file existence via GitHub API.
- Workflow paths are normalized to `.github/workflows/{file}`.

### Default workflow / plan uniqueness
- Setting a workflow or Bamboo plan as `isDefault` automatically unsets the previous default for that suite.

---

## Configuration / Env Variables

| Variable | Purpose |
|---|---|
| `GITHUB_APP_SLUG` | GitHub App slug for install URL generation |
| `GITHUB_APP_ID` | App ID for JWT signing |
| `GITHUB_APP_PRIVATE_KEY` | PEM private key for JWT signing |
