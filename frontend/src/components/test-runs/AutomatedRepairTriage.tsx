"use client";

import type { AutomationRepairTriage } from "@testsaurus/shared";

const CAUSES: Record<AutomationRepairTriage["cause"], string> = {
  automation_defect: "Automation defect",
  api_or_application: "API or application flow",
  environment: "Environment",
  test_data: "Test data or setup",
  unknown: "Unknown",
};

/** Rendered inside the report’s evidence disclosure, never repeated in the handoff. */
export function AutomatedRepairTriage({
  triage,
}: {
  triage: AutomationRepairTriage;
}) {
  return (
    <section
      aria-label="Failure classification"
      className="flex flex-col gap-4"
    >
      <h3 className="text-sm font-semibold">Initial investigation</h3>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-[var(--muted-foreground)]">Suspected cause</dt>
          <dd>{CAUSES[triage.cause]}</dd>
        </div>
        <div>
          <dt className="text-[var(--muted-foreground)]">
            Agent confidence · not validation
          </dt>
          <dd className="capitalize">{triage.confidence}</dd>
        </div>
        <div>
          <dt className="text-[var(--muted-foreground)]">Baseline state</dt>
          <dd>
            {triage.baselineState === "defect_present"
              ? "Defect identified before repair"
              : triage.baselineState === "already_fixed"
                ? "Source fix already present"
                : "Not established"}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--muted-foreground)]">Repeatability</dt>
          <dd>
            {triage.repeatability === "consistent_failure"
              ? "Consistent in recorded evidence; no rerun"
              : triage.repeatability === "suspected_intermittent"
                ? "Suspected intermittent failure"
                : "Not established"}
          </dd>
        </div>
      </dl>
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
        {triage.reasoning}
      </p>
      {triage.evidence.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-semibold">Supporting evidence</h4>
          <ul className="flex list-inside list-disc flex-col gap-2 text-sm leading-relaxed">
            {triage.evidence.map((item, index) => (
              <li key={index} className="break-words">
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}
      {triage.limitations.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-semibold">Limitations</h4>
          <ul className="flex list-inside list-disc flex-col gap-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
            {triage.limitations.map((item, index) => (
              <li key={index} className="break-words">
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
