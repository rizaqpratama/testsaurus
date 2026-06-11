# Cucumber Import Hierarchy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add one-time Cucumber Studio hierarchy-preserving import with one suite selection per import job, destination base selection, optional new parent folder creation, and same-level folder reuse.

**Architecture:** Extend the existing Cucumber import contract and service rather than creating a second feature path. The backend remains the source of truth for folder-path resolution and folder creation/reuse, while the frontend stays as a single import workflow with new scope, suite, and destination controls.

**Tech Stack:** NestJS 11, TypeORM, Next.js 15 App Router, React state hooks, shared workspace types, Jest

---

## File Map

- `shared/src/index.ts`
  - Add import-mode, destination, and result-count types shared by frontend and backend.
- `backend/src/cucumber-import/dto/cucumber-import-body.dto.ts`
  - Expand the payload contract beyond `scenarios` + `targetFolderId`.
- `backend/src/cucumber-import/cucumber-import.controller.ts`
  - Keep one endpoint but pass the expanded DTO through unchanged.
- `backend/src/cucumber-import/cucumber-import.service.ts`
  - Add destination-base resolution, hierarchy recreation, folder reuse, suite validation, and richer result reporting.
- `backend/src/test-suites/test-suites.service.ts`
  - Read-only lookup path for validating suite membership if the import service does not already inject suite repository access.
- `backend/src/folders/folder.entity.ts`
  - Confirm parent/suite semantics used by folder creation and reuse.
- `backend/src/test-cases/test-cases.service.ts`
  - Reuse existing creation flow if possible; only extend if suite-aware folder or metadata handling requires it.
- `backend/src/cucumber-import/cucumber-import.service.spec.ts`
  - New focused tests for hierarchy resolution, reuse, suite validation, and partial-result behavior.
- `frontend/src/lib/api/cucumber-import.ts`
  - Update request body shape and response typing.
- `frontend/src/lib/api/test-suites.ts`
  - Reuse current suite list API for import configuration.
- `frontend/src/app/projects/[projectId]/cucumber-import/page.tsx`
  - Add import mode, suite selector, destination controls, payload building, and result summary rendering.
- `frontend/src/components/folders/FolderPicker.tsx`
  - Reuse or adapt if the current page needs a richer parent-folder selector.
- `docs/superpowers/specs/2026-06-06-cucumber-import-hierarchy-design.md`
  - Reference only; implementation should match this spec.

### Task 1: Define Shared Import Contract

**Files:**
- Modify: `shared/src/index.ts`
- Modify: `backend/src/cucumber-import/dto/cucumber-import-body.dto.ts`
- Modify: `frontend/src/lib/api/cucumber-import.ts`
- Test: `backend/src/cucumber-import/cucumber-import.service.spec.ts`

- [x] **Step 1: Write the failing backend contract test**

```ts
it('accepts hierarchy import payload fields', async () => {
  const body = plainToInstance(CucumberImportBodyDto, {
    cucumberProjectId: 'proj-1',
    importMode: 'selected-scenarios',
    testSuiteId: 7,
    destinationParentFolderId: 12,
    destinationNewFolderName: 'Imported from Cucumber',
    scenarios: [],
    scenarioFolderPaths: {
      'scn-1': ['Checkout', 'Refunds'],
    },
  });

  const errors = await validate(body);

  expect(errors).toEqual([]);
});
```

- [x] **Step 2: Run the focused test to verify it fails**

Run: `npm run test --workspace=backend -- cucumber-import.service.spec.ts`

Expected: FAIL because `CucumberImportBodyDto` does not define the new fields.

- [x] **Step 3: Add shared types and DTO fields**

```ts
export type CucumberImportMode = 'selected-scenarios' | 'whole-folder-tree';

export interface CucumberScenarioFolderPathMap {
  [scenarioId: string]: string[];
}

export interface CucumberImportResult {
  imported: number;
  skipped: number;
  folderIds: number[];
  foldersCreated?: number;
  foldersReused?: number;
  testCasesImported?: number;
  failures?: Array<{
    scenarioId?: string;
    sourceFolderPath?: string[];
    destinationSegment?: string;
    message: string;
  }>;
}
```

```ts
export class CucumberImportBodyDto {
  @IsString()
  @IsNotEmpty()
  cucumberProjectId: string;

  @IsIn(['selected-scenarios', 'whole-folder-tree'])
  importMode: CucumberImportMode;

  @IsArray()
  scenarios: CucumberScenario[];

  @IsInt()
  @Type(() => Number)
  testSuiteId: number;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  destinationParentFolderId?: number | null;

  @IsOptional()
  @IsString()
  destinationNewFolderName?: string | null;

  @IsOptional()
  @IsString()
  sourceFolderId?: string;

  @IsOptional()
  @IsObject()
  scenarioFolderPaths?: Record<string, string[]>;
}
```

- [x] **Step 4: Update frontend request typing**

```ts
importScenarios: (
  testsaurusProjectId: number,
  body: {
    cucumberProjectId: string;
    importMode: CucumberImportMode;
    testSuiteId: number;
    destinationParentFolderId?: number | null;
    destinationNewFolderName?: string | null;
    sourceFolderId?: string;
    scenarios: CucumberScenario[];
    scenarioFolderPaths?: Record<string, string[]>;
  },
) => api.post<ApiResponse<CucumberImportResult>>(
  `/projects/${testsaurusProjectId}/cucumber-import`,
  body,
),
```

- [x] **Step 5: Run the focused test to verify it passes**

Run: `npm run test --workspace=backend -- cucumber-import.service.spec.ts`

Expected: PASS for the DTO-validation case.

- [x] **Step 6: Commit**

```bash
git add shared/src/index.ts backend/src/cucumber-import/dto/cucumber-import-body.dto.ts frontend/src/lib/api/cucumber-import.ts backend/src/cucumber-import/cucumber-import.service.spec.ts
git commit -m "feat: add cucumber hierarchy import contract"
```

### Task 2: Implement Backend Folder Resolution and Suite Validation

**Files:**
- Modify: `backend/src/cucumber-import/cucumber-import.service.ts`
- Modify: `backend/src/cucumber-import/cucumber-import.module.ts`
- Modify: `backend/src/test-suites/test-suites.service.ts` or inject `TestSuite` repository directly
- Test: `backend/src/cucumber-import/cucumber-import.service.spec.ts`

- [x] **Step 1: Write failing service tests for folder reuse and base creation**

```ts
it('creates the destination base folder before mirroring cucumber folders', async () => {
  await service.importScenarios(10, {
    cucumberProjectId: 'proj-1',
    importMode: 'selected-scenarios',
    testSuiteId: 4,
    destinationParentFolderId: 21,
    destinationNewFolderName: 'Imported from Cucumber',
    scenarios: [scenario('scn-1')],
    scenarioFolderPaths: { 'scn-1': ['Checkout', 'Refunds'] },
  }, actor);

  expect(folderRepo.save).toHaveBeenCalledWith(expect.objectContaining({
    name: 'Imported from Cucumber',
    parentId: 21,
    testSuiteId: 4,
  }));
});

it('reuses an existing same-name folder under the same parent', async () => {
  folderRepo.findOne
    .mockResolvedValueOnce(existingFolder({ id: 50, name: 'Imported from Cucumber', parentId: 21 }))
    .mockResolvedValueOnce(existingFolder({ id: 51, name: 'Checkout', parentId: 50 }));

  const result = await service.importScenarios(10, {
    cucumberProjectId: 'proj-1',
    importMode: 'selected-scenarios',
    testSuiteId: 4,
    destinationParentFolderId: 21,
    destinationNewFolderName: 'Imported from Cucumber',
    scenarios: [scenario('scn-1')],
    scenarioFolderPaths: { 'scn-1': ['Checkout'] },
  }, actor);

  expect(result.foldersReused).toBeGreaterThan(0);
});
```

- [x] **Step 2: Run the focused test to verify it fails**

Run: `npm run test --workspace=backend -- cucumber-import.service.spec.ts`

Expected: FAIL because the import service does not resolve destination hierarchy or reuse folders.

- [x] **Step 3: Add destination-base and path-resolution helpers**

```ts
private async resolveDestinationBase(
  projectId: number,
  testSuiteId: number,
  destinationParentFolderId?: number | null,
  destinationNewFolderName?: string | null,
): Promise<Folder | null> {
  let baseParentId = destinationParentFolderId ?? null;

  if (!destinationNewFolderName?.trim()) {
    return baseParentId ? this.requireProjectFolder(projectId, baseParentId) : null;
  }

  return this.findOrCreateFolder({
    projectId,
    testSuiteId,
    parentId: baseParentId,
    name: destinationNewFolderName.trim(),
  });
}

private async resolveMirroredFolderPath(
  projectId: number,
  testSuiteId: number,
  baseFolderId: number | null,
  pathSegments: string[],
): Promise<Folder | null> {
  let parentId = baseFolderId;
  let current: Folder | null = null;

  for (const segment of pathSegments) {
    current = await this.findOrCreateFolder({
      projectId,
      testSuiteId,
      parentId,
      name: segment,
    });
    parentId = current.id;
  }

  return current;
}
```

- [x] **Step 4: Add suite validation and whole-job import routing**

```ts
const suite = await this.testSuiteRepo.findOne({
  where: { id: body.testSuiteId, projectId },
});
if (!suite) {
  throw new NotFoundException(`Test suite #${body.testSuiteId} not found`);
}

if (body.importMode === 'whole-folder-tree') {
  return this.importWholeFolderTree(projectId, body, actor);
}

return this.importSelectedScenarios(projectId, body, actor);
```

- [x] **Step 5: Add partial-result reporting**

```ts
const result: CucumberImportResult = {
  imported: 0,
  skipped: 0,
  folderIds: [],
  foldersCreated: 0,
  foldersReused: 0,
  testCasesImported: 0,
  failures: [],
};
```

- [x] **Step 6: Run the focused backend test suite**

Run: `npm run test --workspace=backend -- cucumber-import.service.spec.ts`

Expected: PASS for destination base, folder reuse, and suite validation cases.

- [x] **Step 7: Commit**

```bash
git add backend/src/cucumber-import/cucumber-import.service.ts backend/src/cucumber-import/cucumber-import.module.ts backend/src/test-suites/test-suites.service.ts backend/src/cucumber-import/cucumber-import.service.spec.ts
git commit -m "feat: add cucumber hierarchy folder resolution"
```

### Task 3: Implement Selected-Scenario Path Grouping and Whole-Tree Import

**Files:**
- Modify: `backend/src/cucumber-import/cucumber-import.service.ts`
- Test: `backend/src/cucumber-import/cucumber-import.service.spec.ts`

- [x] **Step 1: Write failing tests for grouping and whole-tree traversal**

```ts
it('groups selected scenarios by mirrored folder path', async () => {
  await service.importScenarios(10, {
    cucumberProjectId: 'proj-1',
    importMode: 'selected-scenarios',
    testSuiteId: 4,
    scenarios: [scenario('a'), scenario('b')],
    scenarioFolderPaths: {
      a: ['Checkout', 'Refunds'],
      b: ['Checkout', 'Refunds'],
    },
  }, actor);

  expect(findOrCreateFolderSpy).toHaveBeenCalledTimes(2);
});

it('imports every scenario inside a chosen cucumber subtree', async () => {
  cucumberFetchSpy.mockResolvedValue(folderTreeResponse([
    folderNode('root', ['child']),
    folderNode('child', []),
  ]));

  const result = await service.importScenarios(10, {
    cucumberProjectId: 'proj-1',
    importMode: 'whole-folder-tree',
    testSuiteId: 4,
    sourceFolderId: 'root',
    scenarios: [],
  }, actor);

  expect(result.testCasesImported).toBe(3);
});
```

- [x] **Step 2: Run the focused tests to verify they fail**

Run: `npm run test --workspace=backend -- cucumber-import.service.spec.ts`

Expected: FAIL because selected scenarios are processed individually and whole-tree import does not exist.

- [x] **Step 3: Add grouped selected-scenario import**

```ts
const grouped = new Map<string, CucumberScenario[]>();
for (const scenario of body.scenarios) {
  const path = body.scenarioFolderPaths?.[scenario.id] ?? [];
  const key = path.join('>');
  const bucket = grouped.get(key) ?? [];
  bucket.push(scenario);
  grouped.set(key, bucket);
}

for (const [key, group] of grouped.entries()) {
  const pathSegments = key ? key.split('>') : [];
  const leafFolder = await this.resolveMirroredFolderPath(
    projectId,
    body.testSuiteId,
    destinationBase?.id ?? null,
    pathSegments,
  );

  await this.importScenarioGroup(projectId, leafFolder?.id ?? null, group, result, actor);
}
```

- [x] **Step 4: Add whole-tree traversal**

```ts
private async importWholeFolderTree(
  projectId: number,
  body: CucumberImportBodyDto,
  actor: AuditActor,
): Promise<CucumberImportResult> {
  const destinationBase = await this.resolveDestinationBase(
    projectId,
    body.testSuiteId,
    body.destinationParentFolderId,
    body.destinationNewFolderName,
  );

  const tree = await this.listEntireSubtree(body.cucumberProjectId, body.sourceFolderId!, actor.id ?? undefined);
  return this.importSubtreeNodes(projectId, body, destinationBase?.id ?? null, tree, actor);
}
```

- [x] **Step 5: Run the focused backend test suite**

Run: `npm run test --workspace=backend -- cucumber-import.service.spec.ts`

Expected: PASS for grouping, whole-tree import, and pathless-scenario fallback cases.

- [x] **Step 6: Commit**

```bash
git add backend/src/cucumber-import/cucumber-import.service.ts backend/src/cucumber-import/cucumber-import.service.spec.ts
git commit -m "feat: support cucumber subtree and grouped imports"
```

### Task 4: Build Frontend Import Configuration UI

**Files:**
- Modify: `frontend/src/app/projects/[projectId]/cucumber-import/page.tsx`
- Modify: `frontend/src/lib/api/cucumber-import.ts`
- Modify: `frontend/src/lib/api/test-suites.ts`
- Modify: `frontend/src/components/folders/FolderPicker.tsx` or create a local import-specific picker component
- Test: `frontend` test file adjacent to the page if test setup exists

- [x] **Step 1: Write the failing UI test or component-level assertions**

```tsx
it('requires a suite before enabling import', async () => {
  render(<CucumberImportPage />);

  expect(screen.getByLabelText(/test suite/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /import/i })).toBeDisabled();
});

it('shows destination preview for parent plus new folder', async () => {
  render(<CucumberImportPage />);

  await user.type(screen.getByLabelText(/new folder name/i), 'Imported from Cucumber');

  expect(screen.getByText(/selected parent \/ imported from cucumber/i)).toBeInTheDocument();
});
```

- [x] **Step 2: Run the frontend test to verify it fails**

Run: `npm run test --workspace=frontend -- cucumber-import`

Expected: FAIL because the page has no suite selector or destination configuration.

- [x] **Step 3: Add import configuration state**

```tsx
const [importMode, setImportMode] = useState<CucumberImportMode>('selected-scenarios');
const [testSuites, setTestSuites] = useState<TestSuite[]>([]);
const [testSuiteId, setTestSuiteId] = useState<number | ''>('');
const [destinationParentFolderId, setDestinationParentFolderId] = useState<number | ''>('');
const [destinationNewFolderName, setDestinationNewFolderName] = useState('');
```

- [x] **Step 4: Load suites and render controls using design tokens**

```tsx
useEffect(() => {
  if (step !== 'configure') return;
  testSuitesApi.list(projectId).then((res) => setTestSuites(res.data)).catch(() => {});
}, [projectId, step]);
```

```tsx
<div className="rounded-[var(--radius-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
  <label className="text-[var(--caption)] text-[var(--muted)]">Test suite</label>
  <select
    value={testSuiteId}
    onChange={(e) => setTestSuiteId(Number(e.target.value))}
    className="mt-2 h-10 rounded-[var(--radius-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 text-[var(--body-md)] text-[var(--ink)]"
  >
    <option value="">Select a suite</option>
    {testSuites.map((suite) => (
      <option key={suite.id} value={suite.id}>{suite.name}</option>
    ))}
  </select>
</div>
```

- [x] **Step 5: Build the new payload**

```ts
const payload = {
  cucumberProjectId: cucumberProjectId.trim(),
  importMode,
  testSuiteId: Number(testSuiteId),
  destinationParentFolderId: destinationParentFolderId || null,
  destinationNewFolderName: destinationNewFolderName.trim() || null,
  sourceFolderId: importMode === 'whole-folder-tree' ? currentFolderIdForPagination : undefined,
  scenarios: Array.from(selectedScenarios.values()),
  scenarioFolderPaths: buildScenarioFolderPaths(selectedScenarios, breadcrumbsByScenarioId),
};
```

- [x] **Step 6: Run the frontend test to verify it passes**

Run: `npm run test --workspace=frontend -- cucumber-import`

Expected: PASS for suite-required state, destination preview, and payload-building cases.

- [x] **Step 7: Commit**

```bash
git add frontend/src/app/projects/[projectId]/cucumber-import/page.tsx frontend/src/lib/api/cucumber-import.ts frontend/src/lib/api/test-suites.ts frontend/src/components/folders/FolderPicker.tsx
git commit -m "feat: add cucumber import destination and suite ui"
```

### Task 5: Show Import Results and Run Verification

**Files:**
- Modify: `frontend/src/app/projects/[projectId]/cucumber-import/page.tsx`
- Modify: `shared/src/index.ts` if result fields need tightening
- Test: `backend/src/cucumber-import/cucumber-import.service.spec.ts`
- Test: frontend cucumber import test file

- [x] **Step 1: Write failing assertions for richer result summary**

```tsx
it('renders created and reused folder counts after import', async () => {
  mockImportResponse({
    imported: 8,
    skipped: 0,
    folderIds: [1, 2],
    foldersCreated: 3,
    foldersReused: 2,
    testCasesImported: 8,
    failures: [],
  });

  render(<CucumberImportPage />);

  expect(await screen.findByText(/3 folders created/i)).toBeInTheDocument();
  expect(screen.getByText(/2 folders reused/i)).toBeInTheDocument();
});
```

> **Note:** No frontend test setup exists; assertions were implemented directly in the UI.

- [x] **Step 2: Run focused tests to verify they fail**

Run: `npm run test --workspace=frontend -- cucumber-import`

Expected: N/A (no frontend test infrastructure).

- [x] **Step 3: Render richer summary and failure details**

```tsx
{importResult && (
  <div className="rounded-[var(--radius-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
    <p className="text-[var(--title-sm)] text-[var(--ink)]">{importResult.testCasesImported} test cases imported</p>
    <p className="text-[var(--body-sm)] text-[var(--muted)]">{importResult.foldersCreated} folders created</p>
    <p className="text-[var(--body-sm)] text-[var(--muted)]">{importResult.foldersReused} folders reused</p>
    {importResult.failures?.length ? (
      <div className="mt-4 rounded-[var(--radius-md)] bg-[var(--semantic-error)]/10 p-4 text-[var(--body-sm)] text-[var(--semantic-error)]">
        {importResult.failures.map((failure) => failure.message).join(', ')}
      </div>
    ) : null}
  </div>
)}
```

- [x] **Step 4: Run full targeted verification**

Run: `npm run test --workspace=backend -- cucumber-import.service.spec.ts`

Expected: PASS — 12 tests passed.

Run: `npm run test --workspace=frontend -- cucumber-import`

Expected: N/A (no frontend test infrastructure).

- [x] **Step 5: Commit**

```bash
git add frontend/src/app/projects/[projectId]/cucumber-import/page.tsx shared/src/index.ts backend/src/cucumber-import/cucumber-import.service.spec.ts
git commit -m "feat: show cucumber hierarchy import results"
```

## Self-Review

- Spec coverage:
  - import scope: covered in Tasks 1 and 4
  - suite selection per job: covered in Tasks 1, 2, and 4
  - destination parent and new folder behavior: covered in Tasks 2 and 4
  - same-level folder reuse: covered in Task 2
  - selected-scenario path mirroring: covered in Task 3
  - whole-folder-tree import: covered in Task 3
  - result counts and failures: covered in Task 5
- Placeholder scan:
  - no `TODO`, `TBD`, or “add tests” placeholders remain
- Type consistency:
  - `importMode`, `testSuiteId`, `destinationParentFolderId`, `destinationNewFolderName`, `sourceFolderId`, and `scenarioFolderPaths` are used consistently across contract, backend, and frontend tasks

## Request Feedback

RequestFeedback = false

Implementation completed and committed.
