import type {
  ExecutionLayout,
  ExecutionPlanSummary,
  TestCase,
  TestCaseSelection,
} from '@/types';
import {
  buildExecutionPlanSummaryFromLayout,
  compileLayoutRefsForJob,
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
) {
  const selected = new Set(selectedTestCaseIds);
  const executables: Array<{ testCaseId: number; tcRefId: string | null; tagIds: number[] }> = [];
  const outlineSources: Array<{ testCaseId: number; rowCount: number }> = [];

  for (const testCase of testCases) {
    if (!selected.has(testCase.id)) continue;
    const outlineRows = compileScenarioOutline(testCase.content ?? '');
    if (outlineRows?.length) {
      outlineSources.push({ testCaseId: testCase.id, rowCount: outlineRows.length });
      const indexes = outlineSelections[testCase.id] ?? outlineRows.map((row) => row.outlineIdx);
      for (const index of indexes) {
        const refId = testCase.refId?.trim();
        executables.push({
          testCaseId: testCase.id,
          tcRefId: refId ? `${refId}#${index}` : null,
          tagIds: [],
        });
      }
      continue;
    }

    executables.push({
      testCaseId: testCase.id,
      tcRefId: testCase.refId?.trim() || null,
      tagIds: [],
    });
  }

  return { executables, outlineSources };
}

export function buildDraftExecutionPlanFromLayout(params: {
  layout: ExecutionLayout;
  branch: string;
  testCases: TestCase[];
  selectedTestCaseIds: number[];
  outlineSelections?: TestCaseSelection[] | Record<number, number[]>;
}): ExecutionPlanSummary | null {
  if (!params.branch.trim()) return null;

  const { executables, outlineSources } = buildDispatchPreviewRows(
    params.testCases,
    params.selectedTestCaseIds,
    normalizeOutlineSelections(params.outlineSelections),
  );

  const compiledRefsByJobName: Record<string, string> = {};
  for (const job of params.layout.jobs) {
    compiledRefsByJobName[job.name.trim()] = compileLayoutRefsForJob(
      job.assignments,
      executables,
      outlineSources,
    );
  }

  return buildExecutionPlanSummaryFromLayout({
    layout: params.layout,
    branch: params.branch,
    compiledRefsByJobName,
  });
}
