import { compileScenarioOutline } from '@/lib/gherkin';
import type { ExecutionLayout, TestCase } from '@/types';
import { validateExecutionLayoutAgainstSelection } from '@/types';

export function buildOutlineRowCountByCase(
  testCases: TestCase[],
  selectedTestCaseIds: number[],
): Record<number, number> {
  const selected = new Set(selectedTestCaseIds);
  const outlineRowCountByCase: Record<number, number> = {};
  for (const testCase of testCases) {
    if (!selected.has(testCase.id)) continue;
    const rows = compileScenarioOutline(testCase.content ?? '');
    if (rows?.length) outlineRowCountByCase[testCase.id] = rows.length;
  }
  return outlineRowCountByCase;
}

export function buildOutlineSelectionList(
  outlineSelections: Record<number, number[]>,
): Array<{ testCaseId: number; rowIndexes: number[] }> {
  return Object.entries(outlineSelections).map(([testCaseId, rowIndexes]) => ({
    testCaseId: Number(testCaseId),
    rowIndexes,
  }));
}

export function validateLayoutAgainstCaseSelection({
  layout,
  testCases,
  selectedTestCaseIds,
  outlineSelections,
}: {
  layout: ExecutionLayout;
  testCases: TestCase[];
  selectedTestCaseIds: number[];
  outlineSelections: Record<number, number[]>;
}) {
  return validateExecutionLayoutAgainstSelection({
    layout,
    testCaseIds: selectedTestCaseIds,
    outlineSelections: buildOutlineSelectionList(outlineSelections),
    outlineRowCountByCase: buildOutlineRowCountByCase(testCases, selectedTestCaseIds),
  });
}
