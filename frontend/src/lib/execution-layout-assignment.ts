import type { ExecutionLayout, ExecutionLayoutJob, LayoutSelectionSlot, TestCase } from '@/types';
import { findLayoutSlotJobIndex, normalizeExecutionLayout } from '@/types';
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

export interface LayoutDraftChangeSummary {
  /** Slots that changed from one job to another. */
  moved: Array<{ from: string; to: string; count: number }>;
  /** Slots that had no job and now have one. */
  assigned: Array<{ to: string; count: number }>;
  unassigned: number;
  /** "3 moved Job 1 → Job 2 · 2 unassigned", or '' when nothing changed. */
  text: string;
}

/** Diffs two layouts (same jobs, different assignments) slot by slot. */
export function summarizeLayoutDraftChanges(
  before: ExecutionLayout,
  after: ExecutionLayout,
  slots: LayoutSelectionSlot[],
  outlineRowCountByCase: Record<number, number>,
  outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>,
): LayoutDraftChangeSummary {
  const jobName = (jobIndex: number) => executionLayoutJobName(after.jobs[jobIndex] ?? before.jobs[jobIndex], jobIndex);
  const moved = new Map<string, { from: string; to: string; count: number }>();
  const assigned = new Map<string, { to: string; count: number }>();
  let unassigned = 0;
  for (const slot of slots) {
    const was = findLayoutSlotJobIndex(before, slot, outlineRowCountByCase, outlineSelections);
    const now = findLayoutSlotJobIndex(after, slot, outlineRowCountByCase, outlineSelections);
    if (was === now) continue;
    if (now == null) {
      unassigned += 1;
    } else if (was == null) {
      const entry = assigned.get(jobName(now)) ?? { to: jobName(now), count: 0 };
      entry.count += 1;
      assigned.set(entry.to, entry);
    } else {
      const key = `${was}>${now}`;
      const entry = moved.get(key) ?? { from: jobName(was), to: jobName(now), count: 0 };
      entry.count += 1;
      moved.set(key, entry);
    }
  }
  const movedList = [...moved.values()];
  const assignedList = [...assigned.values()];
  const parts = [
    ...movedList.map((entry) => `${entry.count} moved ${entry.from} → ${entry.to}`),
    ...assignedList.map((entry) => `${entry.count} assigned to ${entry.to}`),
    ...(unassigned ? [`${unassigned} unassigned`] : []),
  ];
  return { moved: movedList, assigned: assignedList, unassigned, text: parts.join(' · ') };
}

/**
 * The job that already holds the most configured cases living in the folders
 * of the cases being added, so related scenarios land together. Falls back to
 * the first job.
 */
export function pickDefaultTargetJobId(
  layout: ExecutionLayout,
  configuredCaseFolderIds: Record<number, number | null>,
  selectedCaseFolderIds: Array<number | null | undefined>,
): string | null {
  const jobs = normalizeExecutionLayout(layout).jobs;
  if (!jobs.length) return null;
  const folders = new Set(selectedCaseFolderIds.filter((id): id is number => id != null));
  let best = 0;
  let bestScore = 0;
  jobs.forEach((job, index) => {
    const score = job.assignments.filter((assignment) => {
      const folderId = configuredCaseFolderIds[assignment.testCaseId];
      return folderId != null && folders.has(folderId);
    }).length;
    if (score > bestScore) {
      best = index;
      bestScore = score;
    }
  });
  return jobs[best].id ?? null;
}
