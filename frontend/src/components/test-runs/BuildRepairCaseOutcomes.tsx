"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import type { AutomationRepairJob } from "@/lib/api/automation-repairs";
import Button from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import NativeSelect from "@/components/ui/Select";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/Field";
import EmptyState from "@/components/ui/EmptyState";
import {
  initialRepairCase, repairCaseFinding, repairCaseNextAction,
  repairCaseOutcome, repairCaseResultPath, repairCaseSources,
} from "@/lib/repair-case-presentation";
import { RepairDisclosure } from "./RepairDisclosure";
import { AutomatedRepairTriage } from "./AutomatedRepairTriage";

export function BuildRepairCaseOutcomes({ job }: { job: AutomationRepairJob }) {
  const [query, setQuery] = useState("");
  const [outcome, setOutcome] = useState("all");
  // undefined means the initial case has not been chosen; null means the user collapsed it.
  const [expandedId, setExpandedId] = useState<number | null | undefined>(undefined);
  const cases = job.cases ?? [];
  useEffect(() => {
    if (expandedId === undefined && cases.length) setExpandedId(initialRepairCase(cases));
  }, [cases, expandedId]);
  const groups = new Map<string, number>();
  for (const item of cases) {
    const name = repairCaseOutcome(item, job);
    groups.set(name, (groups.get(name) ?? 0) + 1);
  }
  // A completed background update may replace the only outcome in a filtered list.
  const effectiveOutcome = groups.size > 1 && groups.has(outcome) ? outcome : "all";
  const matches = (item: typeof cases[number], search: string, filter: string) =>
    (filter === "all" || repairCaseOutcome(item, job) === filter) &&
    `${item.refId} ${item.title} ${repairCaseFinding(item, job)} ${item.preparation?.summary ?? ""}`
      .toLowerCase().includes(search.trim().toLowerCase());
  const filtered = cases.filter((item) => matches(item, query, effectiveOutcome));
  function filterCases(search: string, filter: string) {
    if (!cases.some((item) => item.itemId === expandedId && matches(item, search, filter))) setExpandedId(null);
    setQuery(search);
    setOutcome(filter);
  }

  return (
    <section aria-label="Case outcomes" className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">Case outcomes</h3>
        <p role="status" className="text-xs tabular-nums text-[var(--body)]">
          {filtered.length} of {cases.length}{job.hasMoreCases ? " loaded" : ""} cases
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
          <Input id={`repair-search-${job.id}`} name="repair-case-search" type="search" autoComplete="off"
            placeholder="Search by ID, title, or finding…" value={query}
            onChange={(event) => filterCases(event.target.value, effectiveOutcome)} />
        </Field>
        {groups.size > 1 && <Field className="sm:w-64">
          <FieldLabel htmlFor={`repair-outcome-${job.id}`}>Outcome</FieldLabel>
          <NativeSelect id={`repair-outcome-${job.id}`} name="repair-case-outcome" value={effectiveOutcome}
            onChange={(event) => filterCases(query, event.target.value)}>
            <option value="all">All outcomes ({cases.length})</option>
            {[...groups].map(([name, count]) => <option key={name} value={name}>{name} ({count})</option>)}
          </NativeSelect>
        </Field>}
      </FieldGroup>
      {filtered.length ? (
        <div className="overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)]">
          {filtered.map((item) => {
            const expanded = expandedId === item.itemId;
            const panelId = `repair-case-${job.id}-${item.itemId}`;
            const action = repairCaseNextAction(item, job);
            const evidence = item.historicalFinding ? [] : item.finding?.evidence ?? [];
            const sources = item.historicalFinding ? [] : repairCaseSources(item, job);
            const resultsPath = repairCaseResultPath(item, job);
            return (
              <div key={item.itemId} className="border-b border-[var(--hairline)] last:border-b-0">
                <h4>
                  <button type="button" id={`${panelId}-trigger`} aria-expanded={expanded} aria-controls={panelId}
                    onClick={() => setExpandedId(expanded ? null : item.itemId)}
                    className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 p-4 text-left hover:bg-[var(--canvas-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)] sm:flex-nowrap">
                    <span className="w-24 shrink-0 text-xs font-semibold">{item.refId}</span>
                    <span className="min-w-0 flex-1 basis-1/2 break-words text-sm font-medium sm:basis-auto">{item.title}</span>
                    <Badge variant="outline" className="h-auto max-w-full whitespace-normal">{repairCaseOutcome(item, job)}</Badge>
                    <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform motion-reduce:transition-none" style={{ transform: expanded ? "rotate(180deg)" : undefined }} />
                  </button>
                </h4>
                <article id={panelId} hidden={!expanded} aria-label={`Finding for ${item.refId}`}
                  className="flex min-w-0 flex-col gap-5 [&[hidden]]:hidden border-t border-[var(--hairline)] p-4 sm:p-5">
                  <section className="flex flex-col gap-1.5">
                    <h5 className="text-sm font-semibold">Finding</h5>
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--body)]">{repairCaseFinding(item, job)}</p>
                  </section>
                  <section className="flex flex-col gap-1.5 border-l-2 border-[var(--primary)] pl-3">
                    <h5 className="text-sm font-semibold">{action.title}</h5>
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--body)]">{action.text}</p>
                    {action.note && <p className="text-xs leading-relaxed text-[var(--body)]">{action.note}</p>}
                  </section>
                  {(evidence.length > 0 || sources.length > 0) && (
                    <section className="flex flex-col gap-2">
                      <h5 className="text-sm font-semibold">Evidence recorded by the agent</h5>
                      {evidence.length > 0 && <ul className="flex list-disc flex-col gap-2 pl-4 text-sm leading-relaxed text-[var(--body)]">
                        {evidence.slice(0, 2).map((statement, index) => <li key={index} className="break-words">{statement}</li>)}
                      </ul>}
                      {sources.slice(0, 2).map((source) => (
                        <a key={`${source.path}:${source.line}`} href={source.href} target="_blank" rel="noopener noreferrer"
                          className="break-words text-xs underline underline-offset-4 hover:text-[var(--primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--ring)]">
                          {source.path}:{source.line} · inspected source
                        </a>
                      ))}
                      {(evidence.length > 2 || sources.length > 2) && <p className="text-xs text-[var(--body)]">Additional recorded evidence is available in Full analysis.</p>}
                    </section>
                  )}
                  {item.finding && !item.historicalFinding && (
                    <RepairDisclosure title="Full analysis">
                      <AutomatedRepairTriage triage={item.finding} />
                      {sources.length > 0 && <ul className="mt-4 flex flex-col gap-2">
                        {sources.map((source) => <li key={`${source.path}:${source.line}`}><a href={source.href} target="_blank" rel="noopener noreferrer" className="break-words text-xs underline underline-offset-4 hover:text-[var(--primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--ring)]">{source.path}:{source.line}</a></li>)}
                      </ul>}
                    </RepairDisclosure>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-[var(--body)]">Execution steps, full logs, and all attachments</span>
                    {resultsPath ? <Button variant="outline" asChild><Link href={resultsPath}>Open test result<ArrowUpRight data-icon="inline-end" aria-hidden="true" /></Link></Button>
                      : <span className="text-xs text-[var(--body)]">Execution details are unavailable for this saved case.</span>}
                  </div>
                </article>
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState title={cases.length ? "No matching cases" : "No case outcomes yet"}
          description={cases.length ? "Try another search or reset the outcome filter." : "Case findings will appear here when they are available."}
          action={cases.length ? <Button variant="outline" onClick={() => filterCases("", "all")}>Clear filters</Button> : undefined} />
      )}
    </section>
  );
}
