import type { ExecutionLayout, ExecutionLayoutJob, LayoutSelectionSlot, TestCase, TestRunAutomationConfiguration } from '@/types';
import { buildLayoutSelectionSlots } from '@/types';
import { buildOutlineRowCountByCase } from './execution-layout-selection';
import { executionLayoutSlotKey } from './execution-layout-assignment';
import { normalizeJobLayoutForEditor } from './job-plan-phase-order';

function assignedSlots(job: ExecutionLayoutJob, slots: LayoutSelectionSlot[]) {
  return slots.filter((slot) => job.assignments.some((assignment) => assignment.testCaseId === slot.testCaseId &&
    (slot.outlineIdx == null || !assignment.rowIndexes?.length || assignment.rowIndexes.includes(slot.outlineIdx))));
}

function membership(slots: LayoutSelectionSlot[]) {
  const testCaseIds = [...new Set(slots.map((slot) => slot.testCaseId))].sort((a, b) => a - b);
  const outlineSelections: Record<number, number[]> = {};
  for (const slot of slots) if (slot.outlineIdx != null) {
    outlineSelections[slot.testCaseId] ??= [];
    if (!outlineSelections[slot.testCaseId].includes(slot.outlineIdx)) outlineSelections[slot.testCaseId].push(slot.outlineIdx);
  }
  Object.values(outlineSelections).forEach((rows) => rows.sort((a, b) => a - b));
  return { testCaseIds, outlineSelections };
}

export function jobSettingsMembership(configuration: TestRunAutomationConfiguration, jobId: string, cases: TestCase[]) {
  const job = configuration.executionLayout?.jobs.find((entry) => entry.id === jobId);
  const counts = buildOutlineRowCountByCase(cases, configuration.testCaseIds);
  const slots = buildLayoutSelectionSlots(configuration.testCaseIds, configuration.outlineSelections ?? [], counts);
  return membership(job ? assignedSlots(job, slots) : []);
}

/** Preserve other jobs, unrelated settings, and unassigned run slots. Expand
 * wildcard outline assignments against the OLD membership before adding rows. */
export function buildJobSettingsUpdate(input: {
  configuration: TestRunAutomationConfiguration;
  job: ExecutionLayoutJob;
  selected: number[];
  outlines: Record<number, number[]>;
  cases: TestCase[];
}) {
  const { configuration, job, selected, outlines, cases } = input;
  const original = configuration.executionLayout!;
  const counts = buildOutlineRowCountByCase(cases, [...new Set([...configuration.testCaseIds, ...selected])]);
  const oldSlots = buildLayoutSelectionSlots(configuration.testCaseIds, configuration.outlineSelections ?? [], counts);
  const originalJob = original.jobs.find((entry) => entry.id === job.id)!;
  const oldJobKeys = new Set(assignedSlots(originalJob, oldSlots).map(executionLayoutSlotKey));
  const newJobSlots = buildLayoutSelectionSlots(selected, Object.entries(outlines).filter(([id]) => selected.includes(Number(id))).map(([id, rowIndexes]) => ({ testCaseId: Number(id), rowIndexes })), counts);
  const newJobKeys = new Set(newJobSlots.map(executionLayoutSlotKey));
  const reassignments: Array<{ jobName: string; testCaseId: number; outlineIdx: number | null }> = [];
  const otherSlots = new Map<string, LayoutSelectionSlot>();
  const assignments = (slots: LayoutSelectionSlot[]) => {
    const grouped = membership(slots);
    return grouped.testCaseIds.map((testCaseId) => ({ testCaseId, ...(grouped.outlineSelections[testCaseId] ? { rowIndexes: grouped.outlineSelections[testCaseId] } : {}) }));
  };
  const jobs = original.jobs.map((candidate) => {
    if (candidate.id === job.id) return { ...job, assignments: assignments(newJobSlots) };
    const slots = assignedSlots(candidate, oldSlots).filter((slot) => {
      if (!newJobKeys.has(executionLayoutSlotKey(slot))) return true;
      reassignments.push({ jobName: candidate.name, ...slot });
      return false;
    });
    slots.forEach((slot) => otherSlots.set(executionLayoutSlotKey(slot), slot));
    return { ...candidate, assignments: assignments(slots) };
  });
  const runSlots = new Map(oldSlots.filter((slot) => !oldJobKeys.has(executionLayoutSlotKey(slot))).map((slot) => [executionLayoutSlotKey(slot), slot]));
  otherSlots.forEach((slot, key) => runSlots.set(key, slot));
  newJobSlots.forEach((slot) => runSlots.set(executionLayoutSlotKey(slot), slot));
  const selection = membership([...runSlots.values()]);
  const layout: ExecutionLayout = normalizeJobLayoutForEditor({ ...original, jobs });
  return { layout, ...selection, reassignments };
}

export function otherJobAnnotations(configuration: TestRunAutomationConfiguration, jobId: string, cases: TestCase[]) {
  const counts = buildOutlineRowCountByCase(cases, configuration.testCaseIds);
  const slots = buildLayoutSelectionSlots(configuration.testCaseIds, configuration.outlineSelections ?? [], counts);
  const caseOwners = new Map<number, Set<string>>();
  const rowAnnotations: Record<string, string> = {};
  for (const job of configuration.executionLayout?.jobs ?? []) {
    if (job.id === jobId) continue;
    for (const slot of assignedSlots(job, slots)) {
      if (!caseOwners.has(slot.testCaseId)) caseOwners.set(slot.testCaseId, new Set());
      caseOwners.get(slot.testCaseId)!.add(job.name);
      if (slot.outlineIdx != null) rowAnnotations[`${slot.testCaseId}:${slot.outlineIdx}`] = `Assigned to ${job.name}`;
    }
  }
  return { caseAnnotations: Object.fromEntries([...caseOwners].map(([id, names]) => [id, `Assigned to ${[...names].join(', ')}`])), rowAnnotations };
}
