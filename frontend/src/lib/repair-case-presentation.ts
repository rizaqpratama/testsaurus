import { validRepairRepository, validRepairSourceReference } from "@/types";
import type { AutomationRepairJob, AutomationRepairJobView } from "@/lib/api/automation-repairs";

export type RepairCase = NonNullable<AutomationRepairJobView["cases"]>[number];

export function repairCaseOutcome(item: RepairCase, job: AutomationRepairJob): string {
  if (item.investigationStatus === "excluded_by_limit") return "Not investigated · case limit reached";
  if (item.historicalFinding) return "Historical finding";
  if (item.preparation?.status === "prepared") return "Change prepared";
  if (item.preparation?.status === "blocked") return "Preparation blocked";
  if (item.preparation?.status === "no_change") return "No change prepared";
  if (!item.finding) return ["failed", "cancelled"].includes(job.status) ? "Not reviewed" : "Awaiting review";
  if (item.finding.action === "already_fixed") return "Source fix already present";
  if (item.finding.action === "repair") return job.repairRequested ? "Awaiting preparation" : "Fix recommended";
  if (item.finding.action === "retry") return "Rerun recommended";
  return "Needs other action";
}

export function repairCaseFinding(item: RepairCase, job: AutomationRepairJob): string {
  if (item.investigationStatus === "excluded_by_limit")
    return `Not investigated because this execution reached its ${job.progress?.caseLimit ?? 20}-case limit. No automatic follow-up is queued.`;
  if (item.historicalFinding)
    return `Saved in historical investigation #${item.historicalInvestigationId ?? job.id}. Individual findings were not recorded; PR coverage may differ.`;
  return item.finding?.summary?.trim() || item.finding?.reasoning ||
    (["failed", "cancelled"].includes(job.status)
      ? "Not reviewed before the investigation stopped."
      : "Waiting for the worker to review this case.");
}

export function repairCaseNextAction(item: RepairCase, job: AutomationRepairJob): { title: string; text: string; note?: string } {
  if (item.investigationStatus === "excluded_by_limit")
    return { title: "Next action", text: "Review this failure in the test result or continue locally. No automatic follow-up is queued." };
  if (item.historicalFinding)
    return { title: "Next action", text: "Review the saved investigation and test result before deciding on a change or rerun." };
  if (item.preparation?.status === "prepared")
    return { title: "Proposed change", text: item.preparation.summary, note: "Validation has not run. Review the change, then rerun this scenario on the repair branch." };
  if (item.preparation?.status === "blocked")
    return { title: "Blocker", text: item.preparation.summary, note: "No automation change was prepared for this case. Continue locally with the saved findings." };
  if (item.preparation?.status === "no_change")
    return { title: "Preparation outcome", text: item.preparation.summary, note: "No automation change was prepared for this case. Review the finding before continuing locally." };
  if (!item.finding)
    return { title: "Next action", text: ["failed", "cancelled"].includes(job.status)
      ? "Review the test result or continue investigation locally. This saved investigation cannot resume automatically."
      : "Wait for the worker to record a finding. Progress updates automatically." };
  switch (item.finding.action) {
    case "repair":
      return { title: "Next action", text: ["failed", "cancelled", "needs_human"].includes(job.status)
        ? "No change was prepared for this case. Review the saved finding and continue locally."
        : job.repairRequested
          ? "Fix preparation was requested. Check the report status for progress or blockers."
          : job.progress?.complete === false || ["queued", "running"].includes(job.status)
            ? "Wait for the investigation to finish before requesting fix preparation."
            : "Review the finding, then use Create draft PR to request fix preparation. No change has been prepared for this case yet." };
    case "already_fixed":
      return { title: "Next action", text: "Review the inspected source and rerun this scenario. A source fix does not confirm that the scenario passes; no rerun has been started." };
    case "retry":
      return { title: "Next action", text: "Review the recorded evidence, then rerun this scenario if appropriate. No rerun has been started." };
    case "insufficient_evidence":
      return { title: "Next action", text: "Review the test result for missing evidence or continue locally. The saved evidence does not support a reliable repair." };
    default:
      return { title: "Next action", text: "Review the finding and recorded evidence, then continue locally if more investigation is needed." };
  }
}

export function initialRepairCase(cases: RepairCase[]): number | null {
  return (cases.find((item) => item.preparation?.status === "blocked" || item.preparation?.status === "no_change" ||
    (!item.preparation && item.finding && ["investigate", "insufficient_evidence", "retry"].includes(item.finding.action))) ?? cases[0])?.itemId ?? null;
}

/** Only link to a saved result in this report's project and run. */
export function repairCaseResultPath(item: RepairCase, job: AutomationRepairJob): string | null {
  const path = item.resultsPath;
  return path && path.length <= 1000 && !path.includes("\\") &&
    new RegExp(`^/projects/${job.projectId}/test-runs/${job.testRunId}/test-cases/[1-9]\\d*(?:\\?[^#\\s]*)?$`).test(path)
    ? path : null;
}

export function repairCaseSources(item: Pick<RepairCase, "finding">, job: AutomationRepairJob) {
  if (!validRepairRepository(`${job.repositoryOwner}/${job.repositoryName}`) || !/^[a-f\d]{40,64}$/i.test(job.sourceCommit ?? "")) return [];
  return (item.finding?.sourceReferences ?? []).filter(validRepairSourceReference).map((ref) => ({
    ...ref,
    href: `https://github.com/${job.repositoryOwner}/${job.repositoryName}/blob/${job.sourceCommit}/${ref.path}#L${ref.line}`,
  }));
}
