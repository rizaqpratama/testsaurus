"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, ChevronRight, FileText, ImageIcon } from "lucide-react";
import { validRepairSourceReference } from "@/types";
import type { AutomationRepairJob, AutomationRepairJobView } from "@/lib/api/automation-repairs";
import Button from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import NativeSelect from "@/components/ui/Select";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/Field";
import EmptyState from "@/components/ui/EmptyState";
import { cn } from "@/lib/cn";
import { RepairDisclosure } from "./RepairDisclosure";
import { AutomatedRepairTriage } from "./AutomatedRepairTriage";
import { safeRepairArtifactPath } from "@/lib/repair-handoff";

type RepairCase = NonNullable<AutomationRepairJobView["cases"]>[number];

function group(item: RepairCase, repairRequested = false): string {
  if (item.investigationStatus === "excluded_by_limit") return "Not investigated—case limit reached";
  if (item.historicalFinding) return "Historical findings";
  if (item.preparation?.status === "prepared") return "Automation changes prepared";
  if (!item.finding) return "Not yet reviewed";
  if (item.finding.action === "already_fixed") return "Already fixed in the inspected source";
  if (item.finding.action === "repair" && !item.preparation)
    return repairRequested ? "Awaiting automation repair" : "Automation fix recommended";
  return "Needs other action";
}

function caseSummary(item: RepairCase, job: AutomationRepairJob): string {
  if (item.investigationStatus === "excluded_by_limit")
    return `Not investigated because this execution reached its ${job.progress?.caseLimit ?? 20}-case limit. No automatic follow-up is queued.`;
  return item.preparation?.summary ?? item.finding?.summary ??
    (item.historicalFinding
      ? `Saved in historical investigation #${item.historicalInvestigationId ?? job.id}. Individual findings were not recorded; PR coverage may differ.`
      : item.finding ? item.finding.reasoning.slice(0, 240)
      : ["failed", "cancelled"].includes(job.status)
        ? "Not reviewed before the investigation stopped. Review the evidence or continue investigation locally."
        : "Waiting for the worker to review this case.");
}

export function BuildRepairCaseOutcomes({ job }: { job: AutomationRepairJob }) {
  const [query, setQuery] = useState("");
  const [outcome, setOutcome] = useState("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const cases = job.cases ?? [];
  const groups = new Map<string, number>();
  for (const item of cases) {
    const name = group(item, job.repairRequested);
    groups.set(name, (groups.get(name) ?? 0) + 1);
  }
  const filtered = cases.filter((item) =>
    (outcome === "all" || group(item, job.repairRequested) === outcome) &&
    `${item.refId} ${item.title} ${caseSummary(item, job)}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const selected = filtered.find((item) => item.itemId === selectedId) ??
    filtered.find((item) => group(item, job.repairRequested) === "Needs other action") ?? filtered[0];

  return (
    <section aria-label="Case outcomes" className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold">Case outcomes</h3>
          <p className="mt-1 text-sm text-[var(--body)]">Select a case to review its finding and evidence.</p>
        </div>
        <p role="status" className="text-xs tabular-nums text-[var(--body)]">
          {filtered.length} of {cases.length} loaded cases
        </p>
      </div>
      {job.protocolVersion !== 2 && (
        <p className="text-xs text-[var(--body)]">Historical coverage reflects saved investigations, not a new full-build review.</p>
      )}
      {(job.caseCount ?? 0) > cases.length && (
        <p className="text-xs text-[var(--body)]">Showing {cases.length} of {job.caseCount} cases. Load more below for the remaining outcomes. Search and filters apply to loaded cases.</p>
      )}
      <FieldGroup className="sm:flex-row sm:items-end">
        <Field className="min-w-0 sm:flex-1">
          <FieldLabel htmlFor={`repair-search-${job.id}`}>Search cases</FieldLabel>
          <Input id={`repair-search-${job.id}`} name="repair-case-search" type="search" autoComplete="off" placeholder="Search by ID, title, or finding…" value={query} onChange={(event) => setQuery(event.target.value)} />
        </Field>
        <Field className="sm:w-72">
          <FieldLabel htmlFor={`repair-outcome-${job.id}`}>Outcome</FieldLabel>
          <NativeSelect id={`repair-outcome-${job.id}`} name="repair-case-outcome" value={outcome} onChange={(event) => setOutcome(event.target.value)}>
            <option value="all">All outcomes ({cases.length})</option>
            {[...groups].map(([name, count]) => <option key={name} value={name}>{name} ({count})</option>)}
          </NativeSelect>
        </Field>
      </FieldGroup>
      {selected ? (
        <div className="grid min-w-0 overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.65fr)]">
          <nav aria-label="Repair cases" className="max-h-64 overflow-y-auto overscroll-contain border-b border-[var(--hairline)] bg-[var(--canvas-soft)] p-2 lg:max-h-[36rem] lg:border-b-0 lg:border-r">
            <ul className="flex flex-col gap-1">
              {filtered.map((item) => (
                <li key={item.itemId} style={{ contentVisibility: "auto", containIntrinsicSize: "auto 110px" }}>
                  <button type="button" aria-current={selected.itemId === item.itemId ? "true" : undefined} aria-controls={`repair-case-detail-${job.id}`} onClick={() => setSelectedId(item.itemId)} className={cn("flex w-full items-start gap-2 rounded-[var(--rounded-md)] border p-3 text-left outline-none transition-colors hover:bg-[var(--surface-card)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]", selected.itemId === item.itemId ? "border-[var(--hairline-strong)] bg-[var(--surface-card)]" : "border-transparent")}>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold">{item.refId}</span>
                      <span className="mt-1 block break-words text-sm leading-snug">{item.title}</span>
                      <span className="mt-2 flex items-center gap-1 text-xs text-[var(--body)]">
                        {item.preparation?.status === "prepared" && <Check aria-hidden="true" className="size-3 shrink-0" />}
                        {group(item, job.repairRequested)}
                      </span>
                    </span>
                    <ChevronRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--body)]" />
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <article key={selected.itemId} id={`repair-case-detail-${job.id}`} aria-label={`Finding for ${selected.refId}`} className="flex min-w-0 flex-col gap-4 p-4 lg:max-h-[36rem] lg:overflow-y-auto lg:overscroll-contain lg:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold">{selected.refId}</span>
              <Badge variant="outline" className="h-auto max-w-full whitespace-normal">{group(selected, job.repairRequested)}</Badge>
            </div>
            <h4 className="break-words text-base font-semibold leading-snug">{selected.title}</h4>
            <p className="break-words text-sm leading-relaxed text-[var(--body)]">{caseSummary(selected, job)}</p>
            {selected.resultsPath && (
              <Button variant="outline" asChild className="w-fit">
                <Link href={selected.resultsPath}>Open test result<ArrowUpRight data-icon="inline-end" aria-hidden="true" /></Link>
              </Button>
            )}
            {selected.finding && <AutomatedRepairTriage triage={selected.finding} compact />}
            {selected.finding?.sourceReferences?.some(validRepairSourceReference) && /^[a-f\d]{40,64}$/i.test(job.sourceCommit ?? "") && (
              <RepairDisclosure title="Inspected source" count={selected.finding.sourceReferences.filter(validRepairSourceReference).length}>
                <ul className="flex flex-col gap-3">
                  {selected.finding.sourceReferences.filter(validRepairSourceReference).map((ref) => (
                    <li key={`${ref.path}:${ref.line}`}><a href={`https://github.com/${job.repositoryOwner}/${job.repositoryName}/blob/${job.sourceCommit}/${ref.path}#L${ref.line}`} target="_blank" rel="noopener noreferrer" className="break-words text-xs underline underline-offset-4 hover:text-[var(--primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--ring)]">{ref.path}:{ref.line}</a></li>
                  ))}
                </ul>
              </RepairDisclosure>
            )}
            {selected.errorLog && (
              <RepairDisclosure title="Failure log">
                <pre tabIndex={0} aria-label={`Failure log for ${selected.refId}`} className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-[var(--rounded-sm)] bg-[var(--canvas-soft)] p-3 font-mono text-xs leading-relaxed focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--ring)]">{selected.errorLog}</pre>
              </RepairDisclosure>
            )}
            {selected.artifacts.length > 0 && (
              <RepairDisclosure title="Screenshots and attachments" count={selected.artifacts.length}>
                <ul className="flex flex-col gap-2">
                  {selected.artifacts.map((artifact) => <li key={artifact.id} className="min-w-0">
                    {safeRepairArtifactPath(artifact.path) ? (
                      <a href={artifact.path!} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-start gap-2 rounded-[var(--rounded-sm)] p-2 text-sm underline-offset-4 hover:bg-[var(--canvas-soft)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--ring)]">
                        {artifact.mimeType.startsWith("image/") ? <ImageIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> : <FileText aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
                        <span className="min-w-0 break-words">{artifact.name}</span>
                        <ArrowUpRight aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                      </a>
                    ) : <p className="break-words text-xs text-[var(--body)]">{artifact.name} · unavailable</p>}
                  </li>)}
                </ul>
              </RepairDisclosure>
            )}
          </article>
        </div>
      ) : (
        <EmptyState title={cases.length ? "No matching cases" : "No case outcomes yet"} description={cases.length ? "Try another search or reset the outcome filter." : "Case findings will appear here when they are available."} action={cases.length ? <Button variant="outline" onClick={() => { setQuery(""); setOutcome("all"); }}>Clear filters</Button> : undefined} />
      )}
    </section>
  );
}
