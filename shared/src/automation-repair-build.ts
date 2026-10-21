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
  triageExecutionId?: string;
  repairExecutionId?: string;
  evidenceSnapshot?: RepairEvidenceSnapshot;
  triageCheckpointHash?: string;
  providerSelection?: RepairBuildState['providerSelection'];
  reusedFindings?: Array<{ itemId: number; fromAttempt?: number; fromExecutionId?: string; evidenceSha256: string }>;
}
export interface RepairEvidenceSnapshot {
  version: 1;
  key: string;
  sha256: string;
  scopeHash: string;
  sourceCommit: string;
  createdAt: string;
}
export interface RepairBuildState {
  /** Enables immutable evidence, partial revalidation and independent triage checkpoints. */
  optimizationVersion?: 1;
  /** Absent on historical uncapped investigations. */
  caseLimit?: number;
  excludedItemIds?: number[];
  /** Sticky availability fallback, reset when QA requests a new preparation pass. */
  providerSelection?: Partial<Record<'triage' | 'repair', 'google' | 'deepseek' | 'opencode'>>;
  /** Review never authorizes edits; repair is set only by QA's PR request. */
  stage?: 'review' | 'repair';
  reviewedBatches?: RepairBuildBatch[];
  startedAt?: string;
  revision: number;
  batches: RepairBuildBatch[];
  patchChecksum: string | null;
}
export const REPAIR_INVESTIGATION_CASE_LIMIT = 20;
export const REPAIR_INVESTIGATION_BATCH_SIZE = 5;
export function newRepairBuild(itemIds: number[]): RepairBuildState {
  if (!itemIds.length || new Set(itemIds).size !== itemIds.length)
    throw new Error("A build requires unique failure items");
  const selected = itemIds.slice(0, REPAIR_INVESTIGATION_CASE_LIMIT);
  const batches: RepairBuildBatch[] = [];
  for (let offset = 0; offset < selected.length; offset += REPAIR_INVESTIGATION_BATCH_SIZE)
    batches.push({
      index: batches.length,
      itemIds: selected.slice(offset, offset + REPAIR_INVESTIGATION_BATCH_SIZE),
      findings: [],
      outcomes: [],
      repaired: false,
    });
  return { optimizationVersion: 1, stage: 'review', caseLimit: REPAIR_INVESTIGATION_CASE_LIMIT,
    excludedItemIds: itemIds.slice(REPAIR_INVESTIGATION_CASE_LIMIT), revision: 0, batches, patchChecksum: null };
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
export interface RepairBuildProgress {
  total: number;
  reviewed: number;
  /** Cases whose accepted findings pass the automation repair gate. */
  recommended?: number;
  prepared: number;
  needsAction: number;
  unprocessed: number;
  complete: boolean;
  caseLimit?: number;
  totalFailures?: number;
  excluded?: number;
}
export function repairBuildProgress(state: RepairBuildState): RepairBuildProgress {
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
    ...(state.caseLimit !== undefined ? {caseLimit:state.caseLimit,totalFailures:total+(state.excludedItemIds?.length ?? 0),excluded:state.excludedItemIds?.length ?? 0} : {}),
    reviewed: findings.length,
    recommended: findings.filter((entry) => permitsAutomationRepair(entry.triage)).length,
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
