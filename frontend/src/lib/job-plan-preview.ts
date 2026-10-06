import type {
  ExecutionPlanSummary,
  JobPlanDocument,
  PlanDispatchExecutableRef,
  PlanDispatchOutlineSource,
  TestCase,
  TestCaseSelection,
} from '@/types';
import {
  buildExecutionPlanSummary,
  caseTagIds,
  compileJobPlanRefsForJob,
  normalizeJobRoutingGroups,
  resolveJobPlanBranch,
} from '@/types';
import { compileScenarioOutline } from '@/lib/gherkin';

function outlineSelectionsMap(selections: TestCaseSelection[] | undefined): Record<number, number[]> {
  const map: Record<number, number[]> = {};
  for (const entry of selections ?? []) {
    map[entry.testCaseId] = [...entry.rowIndexes];
  }
  return map;
}

function normalizeOutlineSelections(
  outlineSelections: TestCaseSelection[] | Record<number, number[]> | undefined,
): Record<number, number[]> {
  if (!outlineSelections) return {};
  if (Array.isArray(outlineSelections)) return outlineSelectionsMap(outlineSelections);
  return outlineSelections;
}

function buildDispatchPreviewRows(
  testCases: TestCase[],
  selectedTestCaseIds: number[],
  outlineSelections: Record<number, number[]>,
): { executables: PlanDispatchExecutableRef[]; outlineSources: PlanDispatchOutlineSource[] } {
  const selected = new Set(selectedTestCaseIds);
  const executables: PlanDispatchExecutableRef[] = [];
  const outlineSources: PlanDispatchOutlineSource[] = [];

  for (const testCase of testCases) {
    if (!selected.has(testCase.id)) continue;
    const tagIds = caseTagIds(testCase);
    const outlineRows = compileScenarioOutline(testCase.content ?? '');
    if (outlineRows?.length) {
      outlineSources.push({ testCaseId: testCase.id, rowCount: outlineRows.length });
      const indexes = outlineSelections[testCase.id] ?? outlineRows.map((row) => row.outlineIdx);
      for (const index of indexes) {
        const refId = testCase.refId?.trim();
        executables.push({
          testCaseId: testCase.id,
          tcRefId: refId ? `${refId}#${index}` : null,
          tagIds,
        });
      }
      continue;
    }

    executables.push({
      testCaseId: testCase.id,
      tcRefId: testCase.refId?.trim() || null,
      tagIds,
    });
  }

  return { executables, outlineSources };
}

export function buildTagNameById(tags: ReadonlyArray<{ id: number; name: string }>): Record<number, string> {
  return Object.fromEntries(tags.map((tag) => [tag.id, tag.name]));
}

export function buildDraftExecutionPlan(params: {
  document: JobPlanDocument;
  planKey: string;
  branch: string;
  testCases: TestCase[];
  selectedTestCaseIds: number[];
  outlineSelections?: TestCaseSelection[] | Record<number, number[]>;
  tagNameById: Record<number, string>;
}): ExecutionPlanSummary | null {
  if (!params.branch.trim()) return null;
  const branchEntry = resolveJobPlanBranch(params.document, params.branch);
  if (!branchEntry) return null;

  const { executables, outlineSources } = buildDispatchPreviewRows(
    params.testCases,
    params.selectedTestCaseIds,
    normalizeOutlineSelections(params.outlineSelections),
  );

  const compiledRefsByJobName: Record<string, string> = {};
  for (const job of branchEntry.jobs) {
    compiledRefsByJobName[job.name.trim()] = compileJobPlanRefsForJob(
      normalizeJobRoutingGroups(job),
      executables,
      outlineSources,
    );
  }

  return buildExecutionPlanSummary({
    document: params.document,
    planKey: params.planKey,
    branch: params.branch,
    phased: true,
    tagNameById: params.tagNameById,
    compiledRefsByJobName,
  });
}
