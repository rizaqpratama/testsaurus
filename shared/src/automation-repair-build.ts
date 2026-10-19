import {
  applyRepairTriageGate,
  permitsAutomationRepair,
} from "./automation-repair-triage";
import type {
  AutomationRepairTriage,
  AutomationRepairUsage,
} from "./automation-repair-types";

export interface RepairCaseFinding {
  itemId: number;
  triage: AutomationRepairTriage;
}
export interface RepairCaseOutcome {
  itemId: number;
  status: "prepared" | "no_change" | "blocked";
  summary: string;
}
export interface RepairBuildBatch {
  index: number;
  itemIds: number[];
  findings: RepairCaseFinding[];
  outcomes: RepairCaseOutcome[];
  repaired: boolean;
  triageAttempt?: number;
  repairAttempt?: number;
  triageUsage?: AutomationRepairUsage;
  repairUsage?: AutomationRepairUsage;
}
export interface RepairBuildState {
  /** Review never authorizes edits; repair is set only by QA's PR request. */
  stage?: 'review' | 'repair';
  reviewedBatches?: RepairBuildBatch[];
  startedAt?: string;
  revision: number;
  batches: RepairBuildBatch[];
  patchChecksum: string | null;
}
export function newRepairBuild(itemIds: number[]): RepairBuildState {
  if (!itemIds.length || new Set(itemIds).size !== itemIds.length)
    throw new Error("A build requires unique failure items");
  const batches: RepairBuildBatch[] = [];
  for (let offset = 0; offset < itemIds.length; offset += 20)
    batches.push({
      index: batches.length,
      itemIds: itemIds.slice(offset, offset + 20),
      findings: [],
      outcomes: [],
      repaired: false,
    });
  return { stage: 'review', revision: 0, batches, patchChecksum: null };
}
export function normalizeCaseFindings(
  value: RepairCaseFinding[],
  itemIds: number[],
): RepairCaseFinding[] {
  if (
    !Array.isArray(value) ||
    value.length !== itemIds.length ||
    new Set(value.map((entry) => entry.itemId)).size !== itemIds.length ||
    value.some((entry) => !itemIds.includes(entry.itemId))
  )
    throw new Error("Each saved failure needs exactly one finding");
  return value.map(({ itemId, triage }) => ({
    itemId,
    triage: applyRepairTriageGate(triage),
  }));
}
export function repairEligibleIds(batch: RepairBuildBatch): number[] {
  return batch.findings
    .filter((entry) => permitsAutomationRepair(entry.triage))
    .map((entry) => entry.itemId);
}
export function buildDiagnosisComplete(state: RepairBuildState): boolean {
  return state.batches.every(
    (batch) => batch.findings.length === batch.itemIds.length,
  );
}
export function buildWorkComplete(state: RepairBuildState): boolean {
  return (
    buildDiagnosisComplete(state) &&
    state.batches.every(
      (batch) => !repairEligibleIds(batch).length || batch.repaired,
    )
  );
}
export function repairBuildProgress(state: RepairBuildState) {
  const findings = state.batches.flatMap((batch) => batch.findings);
  const outcomes = state.batches.flatMap((batch) => batch.outcomes);
  const total = state.batches.reduce(
    (count, batch) => count + batch.itemIds.length,
    0,
  );
  const prepared = outcomes.filter(
    (entry) => entry.status === "prepared",
  ).length;
  return {
    total,
    reviewed: findings.length,
    prepared,
    needsAction:
      findings.filter((entry) => !permitsAutomationRepair(entry.triage))
        .length +
      outcomes.filter((entry) => entry.status !== "prepared").length,
    unprocessed: total - findings.length,
    complete: state.stage === 'review' ? buildDiagnosisComplete(state) : buildWorkComplete(state),
  };
}
export function buildAllowsPublication(state: RepairBuildState): boolean {
  return (
    state.stage !== 'review' &&
    buildWorkComplete(state) &&
    state.batches.some((batch) =>
      batch.outcomes.some(
        (entry) =>
          entry.status === "prepared" &&
          repairEligibleIds(batch).includes(entry.itemId),
      ),
    )
  );
}
