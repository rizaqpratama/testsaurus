import type { ExecutionLayoutJob, LayoutSelectionSlot, TestCase } from '@/types';
import type { TestCaseSort } from '@/lib/api/test-cases';
import { compareTestCases } from '@/lib/test-case-sort';
import { compileScenarioOutline, type CompiledScenario } from '@/lib/gherkin';

export interface AssignmentSlotDisplay {
  primary: string;
  secondary: string;
  detail?: string;
}

export function buildOutlineRowsByCaseId(testCases: Iterable<TestCase>): Map<number, CompiledScenario[]> {
  const map = new Map<number, CompiledScenario[]>();
  for (const testCase of testCases) {
    const rows = compileScenarioOutline(testCase.content ?? '');
    if (rows?.length) map.set(testCase.id, rows);
  }
  return map;
}

export function formatAssignmentSlotDisplay(
  slot: LayoutSelectionSlot,
  testCase: TestCase | null | undefined,
  outlineRowsByCaseId: Map<number, CompiledScenario[]>,
): AssignmentSlotDisplay {
  const refId = testCase?.refId?.trim() || `#${slot.testCaseId}`;
  if (slot.outlineIdx == null) {
    return {
      primary: refId,
      secondary: testCase?.title?.trim() || 'Unknown case',
    };
  }

  const outlineRow = outlineRowsByCaseId.get(slot.testCaseId)?.find((row) => row.outlineIdx === slot.outlineIdx);
  const detail = outlineRow
    ? Object.entries(outlineRow.rowData).slice(0, 3).map(([key, value]) => `${key}=${value}`).join(', ')
    : undefined;

  return {
    primary: `${refId}#${slot.outlineIdx}`,
    secondary: outlineRow?.title?.trim() || testCase?.title?.trim() || 'Scenario outline row',
    detail: detail || undefined,
  };
}

export function formatExecutionLayoutJobLabel(
  job: Pick<ExecutionLayoutJob, 'name' | 'phase'>,
  jobIndex: number,
  maxNameLength = 24,
): string {
  const rawName = job.name.trim() || `Job ${jobIndex + 1}`;
  const name = rawName.length > maxNameLength
    ? `${rawName.slice(0, maxNameLength - 1)}…`
    : rawName;
  return `${name} · ${job.phase}`;
}

export function executionLayoutJobName(
  job: Pick<ExecutionLayoutJob, 'name'>,
  jobIndex: number,
): string {
  return job.name.trim() || `Job ${jobIndex + 1}`;
}

export function executionLayoutSlotKey(slot: LayoutSelectionSlot): string {
  return `${slot.testCaseId}:${slot.outlineIdx ?? 'scenario'}`;
}

export function sortLayoutSlots(
  slots: LayoutSelectionSlot[],
  testCaseById: Map<number, TestCase>,
  sort: TestCaseSort,
): LayoutSelectionSlot[] {
  const compare = compareTestCases(sort);
  return [...slots].sort((slotA, slotB) => {
    const caseA = testCaseById.get(slotA.testCaseId);
    const caseB = testCaseById.get(slotB.testCaseId);
    if (!caseA || !caseB) return 0;
    const byCase = compare(caseA, caseB);
    if (byCase !== 0) return byCase;
    const rowA = slotA.outlineIdx ?? -1;
    const rowB = slotB.outlineIdx ?? -1;
    return rowA - rowB;
  });
}
