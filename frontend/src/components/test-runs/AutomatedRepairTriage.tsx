"use client";

import type { AutomationRepairTriage } from "@/types";
import { RepairDisclosure } from "./RepairDisclosure";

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
  compact = false,
}: {
  triage: AutomationRepairTriage;
  compact?: boolean;
}) {
  return (
    <section
      aria-label="Failure classification"
      className="flex flex-col gap-4"
    >
      {!compact && <h3 className="text-sm font-semibold">Initial investigation</h3>}
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-[var(--body)]">Suspected cause</dt>
          <dd>{CAUSES[triage.cause]}</dd>
        </div>
        <div>
          <dt className="text-[var(--body)]">
            Agent confidence · not validation
          </dt>
          <dd className="capitalize">{triage.confidence}</dd>
        </div>
        <div>
          <dt className="text-[var(--body)]">Baseline state</dt>
          <dd>
            {triage.baselineState === "defect_present"
              ? "Defect identified before repair"
              : triage.baselineState === "already_fixed"
                ? "Source fix already present"
                : "Not established"}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--body)]">Repeatability</dt>
          <dd>
            {triage.repeatability === "consistent_failure"
              ? "Consistent in recorded evidence; no rerun"
              : triage.repeatability === "suspected_intermittent"
                ? "Suspected intermittent failure"
                : "Not established"}
          </dd>
        </div>
      </dl>
      {compact ? (
        <RepairDisclosure title="Agent analysis">
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{triage.reasoning}</p>
        </RepairDisclosure>
      ) : <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{triage.reasoning}</p>}
      {triage.evidence.length > 0 && (
        <RepairDisclosure title="Supporting evidence" count={triage.evidence.length}>
          <ul className="flex list-inside list-disc flex-col gap-2 text-sm leading-relaxed">
            {triage.evidence.map((item, index) => (
              <li key={index} className="break-words">
                {item}
              </li>
            ))}
          </ul>
        </RepairDisclosure>
      )}
      {triage.limitations.length > 0 && (
        <RepairDisclosure title="Limitations" count={triage.limitations.length}>
          <ul className="flex list-inside list-disc flex-col gap-2 text-sm leading-relaxed text-[var(--body)]">
            {triage.limitations.map((item, index) => (
              <li key={index} className="break-words">
                {item}
              </li>
            ))}
          </ul>
        </RepairDisclosure>
      )}
    </section>
  );
}
