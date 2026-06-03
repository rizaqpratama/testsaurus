# Bamboo Variable Streamlining Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove redundant `planUrl` and suite-level `buildUrl` fields from Bamboo suite mappings while preserving current Bamboo run/build behavior.

**Architecture:** Shrink the Bamboo suite mapping contract to stable identifiers only: `name`, `planKey`, and `isDefault`. Keep runtime Bamboo build data on test-run Bamboo build records unchanged, so queueing and run detail behavior continue to rely on execution-time data rather than suite configuration.

**Tech Stack:** NestJS 11, TypeORM migrations, class-validator DTOs, shared TypeScript workspace package, Next.js 15 App Router, Vitest.

---

## File Structure Map

- `backend/src/database/migrations/<timestamp>-DropBambooSuiteUrls.ts` (new)
Responsibility: Remove `planUrl` and `buildUrl` from `test_suite_bamboo_plans`, with reversible `down` SQL.

- `backend/src/test-suites/test-suite-bamboo-plan.entity.ts`
Responsibility: Define the Bamboo suite mapping persistence model without suite-level URL columns.

- `backend/src/test-suites/dto/upsert-test-suite-bamboo-plan.dto.ts`
Responsibility: Validate Bamboo suite mapping create/update payloads containing only `name`, `planKey`, and optional `isDefault`.

- `backend/src/test-suites/test-suites.service.ts`
Responsibility: Persist Bamboo suite mappings without reading or writing removed URL fields.

- `shared/src/index.ts`
Responsibility: Export the shared `TestSuiteBambooPlan` type used by frontend consumers.

- `frontend/src/lib/api/test-suite-plans.ts`
Responsibility: Type Bamboo suite mapping create/update API payloads to match the reduced backend contract.

- `frontend/src/lib/api/test-suite-plans.test.ts`
Responsibility: Verify Bamboo suite mapping API payload shapes.

- `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx`
Responsibility: Render and edit Bamboo suite mappings with only `name`, `planKey`, and `isDefault`.

- `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx`
Responsibility: Cover Bamboo suite mapping fixtures and UI behavior after field removal.

- `docs/backend/modules/test-suites.md`
Responsibility: Document the reduced `TestSuiteBambooPlan` schema.

- `backend/openapi.yaml`
Responsibility: Reflect the reduced Bamboo suite mapping schema if maintained manually in the repo.

### Task 1: Drop Redundant Bamboo Suite Columns

**Files:**
- Create: `backend/src/database/migrations/<timestamp>-DropBambooSuiteUrls.ts`
- Modify: `backend/src/test-suites/test-suite-bamboo-plan.entity.ts`
- Test: none (migration + typecheck verification)

- [ ] **Step 1: Write the migration file**

```ts
import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DropBambooSuiteUrls<TIMESTAMP> implements MigrationInterface {
  name = 'DropBambooSuiteUrls<TIMESTAMP>';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "test_suite_bamboo_plans" DROP COLUMN IF EXISTS "planUrl"`,
    );
    await queryRunner.query(
      `ALTER TABLE "test_suite_bamboo_plans" DROP COLUMN IF EXISTS "buildUrl"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "test_suite_bamboo_plans" ADD COLUMN IF NOT EXISTS "planUrl" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "test_suite_bamboo_plans" ADD COLUMN IF NOT EXISTS "buildUrl" character varying`,
    );
  }
}
```

- [ ] **Step 2: Remove the entity columns**

```ts
// backend/src/test-suites/test-suite-bamboo-plan.entity.ts
@Column()
name: string;

@Column()
planKey: string;

@Column({ default: false })
isDefault: boolean;
```

- [ ] **Step 3: Run backend typecheck**

Run: `npm run typecheck --workspace=backend`
Expected: PASS or FAIL only on still-pending references to removed fields in later tasks.

- [ ] **Step 4: Commit**

```bash
git add backend/src/database/migrations/<timestamp>-DropBambooSuiteUrls.ts backend/src/test-suites/test-suite-bamboo-plan.entity.ts
git commit -m "refactor(bamboo): drop suite url columns"
```

### Task 2: Shrink the Backend Bamboo Plan Contract

**Files:**
- Modify: `backend/src/test-suites/dto/upsert-test-suite-bamboo-plan.dto.ts`
- Modify: `backend/src/test-suites/test-suites.service.ts`
- Test: existing backend Bamboo plan tests if present; otherwise rely on typecheck and downstream API/UI tests

- [ ] **Step 1: Remove the DTO fields**

```ts
import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class UpsertTestSuiteBambooPlanDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  planKey: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
```

- [ ] **Step 2: Remove service reads/writes for the deleted fields**

```ts
const entity = this.bambooPlanRepo.create({
  suiteId,
  name: dto.name.trim(),
  planKey: dto.planKey.trim(),
  isDefault: !!dto.isDefault,
});
```

```ts
if (dto.name !== undefined) plan.name = dto.name.trim();
if (dto.planKey !== undefined) plan.planKey = dto.planKey.trim();
if (dto.isDefault !== undefined) plan.isDefault = !!dto.isDefault;
```

- [ ] **Step 3: Run backend typecheck again**

Run: `npm run typecheck --workspace=backend`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add backend/src/test-suites/dto/upsert-test-suite-bamboo-plan.dto.ts backend/src/test-suites/test-suites.service.ts
git commit -m "refactor(bamboo): simplify suite plan backend contract"
```

### Task 3: Update Shared and Frontend API Types

**Files:**
- Modify: `shared/src/index.ts`
- Modify: `frontend/src/lib/api/test-suite-plans.ts`
- Test: `frontend/src/lib/api/test-suite-plans.test.ts`

- [ ] **Step 1: Write the failing frontend API test expectation**

```ts
it('createBambooPlan calls POST with name and planKey only', () => {
  testSuitePlansApi.createBambooPlan(1, 3, { name: 'Plan A', planKey: 'PROJ-PLAN' });
  expect(mockApi.post).toHaveBeenCalledWith('/projects/1/test-suites/3/bamboo-plans', {
    name: 'Plan A',
    planKey: 'PROJ-PLAN',
  });
});
```

- [ ] **Step 2: Run the focused frontend API test to verify failure**

Run: `npm run test --workspace=frontend -- test-suite-plans.test.ts`
Expected: FAIL while API payload types or expectations still reference removed fields.

- [ ] **Step 3: Remove `planUrl` and `buildUrl` from the shared type and API client payload types**

```ts
// shared/src/index.ts
export interface TestSuiteBambooPlan {
  id: number;
  suiteId: number;
  name: string;
  planKey: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}
```

```ts
// frontend/src/lib/api/test-suite-plans.ts
createBambooPlan: (
  projectId: number,
  suiteId: number,
  data: { name: string; planKey: string; isDefault?: boolean },
) => api.post<ApiResponse<TestSuiteBambooPlan>>(`/projects/${projectId}/test-suites/${suiteId}/bamboo-plans`, data),

updateBambooPlan: (
  projectId: number,
  suiteId: number,
  planId: number,
  data: Partial<{ name: string; planKey: string; isDefault: boolean }>,
) => api.patch<ApiResponse<TestSuiteBambooPlan>>(`/projects/${projectId}/test-suites/${suiteId}/bamboo-plans/${planId}`, data),
```

- [ ] **Step 4: Run the focused frontend API test again**

Run: `npm run test --workspace=frontend -- test-suite-plans.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add shared/src/index.ts frontend/src/lib/api/test-suite-plans.ts frontend/src/lib/api/test-suite-plans.test.ts
git commit -m "refactor(bamboo): remove suite url fields from shared api types"
```

### Task 4: Simplify the Bamboo Plan Settings UI

**Files:**
- Modify: `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx`
- Test: `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx`

- [ ] **Step 1: Add or update a failing UI test fixture without removed fields**

```ts
mockListBambooPlans.mockResolvedValue({
  data: [{ id: 8, name: 'Regression', planKey: 'WEB-REG', isDefault: true }],
});
```

```ts
it('renders Bamboo plan inputs without plan/build url fields', async () => {
  render(<ProjectPlansAndWorkflowsSettings projectId={5} />);

  await screen.findByDisplayValue('Regression');
  expect(screen.queryByPlaceholderText('Plan URL')).toBeNull();
  expect(screen.queryByPlaceholderText('Build URL')).toBeNull();
});
```

- [ ] **Step 2: Run the focused UI test to verify failure**

Run: `npm run test --workspace=frontend -- ProjectPlansAndWorkflowsSettings.test.tsx`
Expected: FAIL while the component still renders `Plan URL` and `Build URL` inputs.

- [ ] **Step 3: Remove URL fields from the draft state and rendered form**

```ts
type PlanDraft = { name: string; planKey: string; isDefault: boolean };

const EMPTY_PLAN: PlanDraft = { name: '', planKey: '', isDefault: false };
```

```ts
await testSuitePlansApi.createBambooPlan(projectId, suiteId, {
  name,
  planKey,
  isDefault: newPlan.isDefault,
});
```

```tsx
<div className="grid gap-3 md:grid-cols-2">
  <input
    value={plan.name}
    onChange={(e) => {
      const next = [...bambooPlans];
      next[idx] = { ...plan, name: e.target.value };
      setBambooPlans(next);
    }}
    placeholder="Plan name"
    className={INPUT_CLASS_NAME}
  />
  <input
    value={plan.planKey}
    onChange={(e) => {
      const next = [...bambooPlans];
      next[idx] = { ...plan, planKey: e.target.value };
      setBambooPlans(next);
    }}
    placeholder="ABC-DEF"
    className={INPUT_CLASS_NAME}
  />
</div>
```

- [ ] **Step 4: Run the focused UI test again**

Run: `npm run test --workspace=frontend -- ProjectPlansAndWorkflowsSettings.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx
git commit -m "refactor(bamboo): simplify suite plan settings ui"
```

### Task 5: Update Docs and Schema Artifacts

**Files:**
- Modify: `docs/backend/modules/test-suites.md`
- Modify: `backend/openapi.yaml`
- Test: none beyond repository checks

- [ ] **Step 1: Remove the deleted fields from backend module docs**

```md
class TestSuiteBambooPlan {
  id: number
  suiteId: number
  name: string
  planKey: string
  isDefault: boolean
  createdAt: Date
  updatedAt: Date
}
```

- [ ] **Step 2: Remove `planUrl` and `buildUrl` from the Bamboo plan schema in `backend/openapi.yaml`**

```yaml
TestSuiteBambooPlan:
  type: object
  properties:
    id:
      type: number
    suiteId:
      type: number
    name:
      type: string
    planKey:
      type: string
    isDefault:
      type: boolean
```

- [ ] **Step 3: Run repository verification commands**

Run: `npm run typecheck`
Expected: PASS

Run: `npm run test --workspace=frontend -- test-suite-plans.test.ts ProjectPlansAndWorkflowsSettings.test.tsx`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add docs/backend/modules/test-suites.md backend/openapi.yaml
git commit -m "docs(bamboo): remove redundant suite url fields"
```

## Self-Review

- Spec coverage:
  - Schema removal is covered by Task 1.
  - Backend DTO/service contract removal is covered by Task 2.
  - Shared/frontend type and API cleanup is covered by Task 3.
  - UI simplification is covered by Task 4.
  - Docs and schema artifacts are covered by Task 5.
- Placeholder scan:
  - The migration filename still depends on the project’s timestamp convention and should be resolved before implementation.
  - `backend/openapi.yaml` update should be skipped only if the project regenerates it automatically during implementation; otherwise keep it in scope.
- Type consistency:
  - Suite-level `planUrl` and `buildUrl` are removed only from `TestSuiteBambooPlan`.
  - Run-level `buildUrl` remains intentionally untouched.
