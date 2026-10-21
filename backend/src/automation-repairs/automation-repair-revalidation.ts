import { newRepairBuild, permitsAutomationRepair, type RepairBuildState } from '@testsaurus/shared';
import type { AutomationRepairJob } from './automation-repair-job.entity';
import { reusableEvidence } from './automation-repair-evidence-snapshot.service';

/** Reuse never grants permission to edit: every repair candidate is revalidated. */
export function prepareRepairPass(job: AutomationRepairJob): RepairBuildState {
  const reviewed = job.buildState!;
  const state: RepairBuildState = { ...newRepairBuild(job.failures.map(failure => failure.itemId)),
    stage: 'repair', reviewedBatches: structuredClone(reviewed.batches), revision: reviewed.revision + 1 };
  if (reviewed.optimizationVersion !== 1) { delete state.optimizationVersion; return state; }
  // Source dependencies can cross batch boundaries. If any scope changed, do
  // not assume the other findings are independent of that changed evidence.
  if (reviewed.batches.length !== state.batches.length || state.batches.some(batch => {
    const prior = reviewed.batches.find(entry => entry.index === batch.index);
    return !prior || JSON.stringify(prior.itemIds) !== JSON.stringify(batch.itemIds)
      || !reusableEvidence(job, batch.itemIds, prior.evidenceSnapshot);
  })) return state;
  for (const batch of state.batches) {
    const prior = reviewed.batches.find(entry => entry.index === batch.index);
    if (!prior || JSON.stringify(prior.itemIds) !== JSON.stringify(batch.itemIds)
      || !reusableEvidence(job, batch.itemIds, prior.evidenceSnapshot)) continue;
    batch.evidenceSnapshot = structuredClone(prior.evidenceSnapshot);
    batch.findings = structuredClone(prior.findings.filter(finding => !permitsAutomationRepair(finding.triage)));
    batch.reusedFindings = batch.findings.map(finding => ({ itemId: finding.itemId,
      fromAttempt: prior.triageAttempt, fromExecutionId: prior.triageExecutionId, evidenceSha256: prior.evidenceSnapshot!.sha256 }));
    batch.repaired = batch.findings.length === batch.itemIds.length;
  }
  return state;
}
