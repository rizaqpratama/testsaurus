"use client";
import { validRepairSourceReference } from "@testsaurus/shared";
import Link from "next/link";
import type {
  AutomationRepairJob,
  AutomationRepairJobView,
} from "@/lib/api/automation-repairs";
import { RepairDisclosure } from "./RepairDisclosure";
import { AutomatedRepairTriage } from "./AutomatedRepairTriage";
import { safeRepairArtifactPath } from "@/lib/repair-handoff";

function group(
  item: NonNullable<AutomationRepairJobView["cases"]>[number],
  repairRequested = false,
): string {
  if (item.investigationStatus === 'excluded_by_limit') return 'Not investigated—case limit reached';
  if (item.historicalFinding) return "Historical findings";
  if (item.preparation?.status === "prepared")
    return "Automation changes prepared";
  if (!item.finding) return "Not yet reviewed";
  if (item.finding.action === "already_fixed")
    return "Already fixed in the inspected source";
  if (item.finding.action === "repair" && !item.preparation)
    return repairRequested ? "Awaiting automation repair" : "Automation fix recommended";
  return "Needs other action";
}
export function BuildRepairCaseOutcomes({ job }: { job: AutomationRepairJob }) {
  const groups = new Map<string, NonNullable<AutomationRepairJob["cases"]>>();
  for (const item of job.cases ?? []) {
    const name = group(item, job.repairRequested);
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return (
    <section aria-label="Case outcomes" className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">Case outcomes</h3>
      {job.protocolVersion !== 2 && (
        <p className="text-xs text-[var(--muted-foreground)]">
          Historical coverage reflects saved investigations, not a new
          full-build review.
        </p>
      )}
      {(job.caseCount ?? 0) > (job.cases?.length ?? 0) && (
        <p className="text-xs text-[var(--muted-foreground)]">
          Showing {job.cases?.length ?? 0} of {job.caseCount} cases. Load more
          below for the remaining outcomes.
        </p>
      )}
      {[...groups].map(([name, items]) => (
        <RepairDisclosure key={name} title={`${name} (${items.length})`}>
          <div className="flex flex-col gap-4">
            {items.map((item) => (
              <article key={item.itemId} className="flex flex-col gap-2">
                <h4 className="text-sm font-medium">
                  {item.resultsPath ? (
                    <Link
                      href={item.resultsPath}
                      className="underline underline-offset-2"
                    >
                      {item.refId} · {item.title}
                    </Link>
                  ) : (
                    `${item.refId} · ${item.title}`
                  )}
                </h4>
                <p className="text-sm text-[var(--muted-foreground)]">
                  {item.investigationStatus === 'excluded_by_limit' ? `Not investigated because this execution reached its ${job.progress?.caseLimit ?? 20}-case limit. No automatic follow-up is queued.` : item.preparation?.summary ??
                    item.finding?.summary ??
                    (item.historicalFinding
                      ? `Saved in historical investigation #${item.historicalInvestigationId ?? job.id}. Individual findings were not recorded; PR coverage may differ.`
                      : item.finding
                        ? item.finding.reasoning.slice(0, 240)
                        : ["failed", "cancelled"].includes(job.status)
                          ? "Not reviewed before the investigation stopped. Review the evidence or continue investigation locally."
                          : "Waiting for the worker to review this case.")}
                </p>
                <RepairDisclosure title={`Evidence and analysis · ${item.refId}`}>
                  <div className="flex flex-col gap-3">
                    {item.finding && (
                      <AutomatedRepairTriage triage={item.finding} />
                    )}
                    {item.finding?.sourceReferences
                      ?.filter(validRepairSourceReference)
                      .map((ref) =>
                        /^[a-f\d]{40,64}$/i.test(job.sourceCommit ?? "") ? (
                          <a
                            key={`${ref.path}:${ref.line}`}
                            href={`https://github.com/${job.repositoryOwner}/${job.repositoryName}/blob/${job.sourceCommit}/${ref.path}#L${ref.line}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm underline underline-offset-2"
                          >
                            {ref.path}:{ref.line} · inspected source
                          </a>
                        ) : null,
                      )}
                    {item.errorLog && (
                      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">
                        {item.errorLog}
                      </pre>
                    )}
                    {item.artifacts.map((artifact) =>
                      safeRepairArtifactPath(artifact.path) ? (
                        <a
                          key={artifact.id}
                          href={artifact.path!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm underline underline-offset-2"
                        >
                          {artifact.mimeType.startsWith("image/")
                            ? "View screenshot"
                            : "View evidence"}{" "}
                          · {artifact.name}
                        </a>
                      ) : (
                        <p
                          key={artifact.id}
                          className="text-xs text-[var(--muted-foreground)]"
                        >
                          {artifact.name} · unavailable
                        </p>
                      ),
                    )}
                  </div>
                </RepairDisclosure>
              </article>
            ))}
          </div>
        </RepairDisclosure>
      ))}
    </section>
  );
}
