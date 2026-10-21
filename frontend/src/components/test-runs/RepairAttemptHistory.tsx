"use client";

import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { redactRepairText } from "@/types";
import type { AutomationRepairAttemptView, AutomationRepairEvent, AutomationRepairJob } from "@/lib/api/automation-repairs";
import Button from "@/components/ui/Button";
import { RepairDisclosure } from "./RepairDisclosure";

function validDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? null : date;
}

function timestamp(value: string | Date) {
  const date = validDate(value);
  return date ? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(date) : null;
}

function duration(attempt: AutomationRepairAttemptView, now: number | null): string | null {
  const start = validDate(attempt.startedAt)?.valueOf();
  const finish = validDate(attempt.finishedAt)?.valueOf();
  const end = finish ?? (attempt.status === "running" ? now : null);
  if (start === undefined || end == null || end < start) return null;
  const seconds = Math.floor((end - start) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const value = hours ? `${hours}h ${minutes}m` : minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
  return `${value}${finish === undefined ? " elapsed" : " duration"}`;
}

export function confirmedAttemptModels(attempt: AutomationRepairAttemptView): string[] {
  const runtime = attempt.runtimeMetadata;
  return [...new Set([
    runtime?.resolvedModel,
    ...(runtime?.executions ?? []).map((execution) => execution.resolvedModel || (!execution.usage?.modelUncertain ? execution.usage?.model : undefined)),
    ...Object.values(attempt.result?.usage ?? {}).map((usage) => !usage?.modelUncertain ? usage?.model : undefined),
  ].filter((model): model is string => Boolean(model?.trim())))];
}

function scrub(value: unknown, key = ""): unknown {
  if (/^(?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|secret|authorization|cookie|set-cookie)$/i.test(key)) return "[REDACTED]";
  if (typeof value === "string") return redactRepairText(value, value.length);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => scrub(item));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, scrub(item, name)]));
  return value;
}

export function buildAttemptDiagnostics(job: AutomationRepairJob, attempt: AutomationRepairAttemptView): string {
  return JSON.stringify(scrub({
    repairId: job.id, projectId: job.projectId, testRunId: job.testRunId,
    executionId: job.executionId, build: job.executionIndex,
    attempt: {
      id: attempt.id, number: attempt.attemptNumber, workerId: attempt.workerId,
      status: attempt.status, phase: attempt.phase,
      startedAt: attempt.startedAt, finishedAt: attempt.finishedAt,
      sourceCommit: attempt.sourceCommit, sessionId: attempt.sessionId,
      runtimeMetadata: attempt.runtimeMetadata, diagnosis: attempt.diagnosis,
      usage: attempt.result?.usage,
      limitations: attempt.result?.triage?.limitations,
    },
    currentReportLimitations: {
      report: job.triage?.limitations ?? [],
      cases: (job.cases ?? []).filter((item) => item.finding?.limitations?.length).map((item) => ({
        itemId: item.itemId, refId: item.refId, limitations: item.finding!.limitations,
      })),
    },
    activity: job.events ?? [],
  }), null, 2);
}

export function repairActivityMilestones(events: AutomationRepairEvent[]) {
  const milestones: Array<{ event: AutomationRepairEvent; label: string }> = [];
  let previousStage = "";
  for (const event of [...events].sort((a, b) => new Date(a.createdAt).valueOf() - new Date(b.createdAt).valueOf())) {
    if (/worker claimed|checking out/i.test(event.message)) continue;
    const important = /unavailable|failed|error|blocked|cancelled|stopped|no safe/i.test(event.message);
    const label = important ? event.message
      : /draft PR available/i.test(event.message) ? "Draft PR ready"
      : /publication queued/i.test(event.message) ? "Publishing draft PR"
      : /preparing (?:automation changes|fix|patch)/i.test(event.message) ? "Preparing changes"
      : event.phase === "queued" ? (/requested/i.test(event.message) ? "Fix preparation requested" : "Investigation queued")
      : ["triaging", "investigating"].includes(event.phase) ? "Investigation started"
      : event.phase === "proposing_patch" ? "Preparing changes"
      : event.phase === "preparing" ? "Preparing investigation"
      : /changes prepared/i.test(event.message) ? "Changes prepared" : "Investigation finished";
    if (!important && previousStage === label) continue;
    if (!important) previousStage = label;
    if (milestones.at(-1)?.label !== label) milestones.push({ event, label });
  }
  return milestones;
}

const statusNames: Record<AutomationRepairAttemptView["status"], string> = {
  queued: "Queued", running: "Running", triaged: "Review complete",
  patch_ready: "Changes prepared", needs_human: "Needs attention", failed: "Failed", cancelled: "Cancelled",
};

function AttemptSummary({ job, attempt, now }: { job: AutomationRepairJob; attempt: AutomationRepairAttemptView; now: number | null }) {
  const [feedback, setFeedback] = useState("");
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const models = confirmedAttemptModels(attempt);
  const elapsed = duration(attempt, now);
  const started = attempt.startedAt && timestamp(attempt.startedAt);
  const finished = attempt.finishedAt && timestamp(attempt.finishedAt);
  const diagnostics = buildAttemptDiagnostics(job, attempt);
  async function copy() {
    try {
      await navigator.clipboard.writeText(diagnostics);
      setFeedback("Diagnostics copied");
    } catch {
      setFeedback("Could not copy. Select the diagnostics below.");
      setShowDiagnostics(true);
    }
  }
  return (
    <li className="flex min-w-0 flex-col gap-2 border-b border-[var(--hairline)] pb-4 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium">Attempt #{attempt.attemptNumber} · {statusNames[attempt.status]}</h4>
        <Button type="button" variant="outline" size="sm" aria-label={`Copy diagnostics for attempt #${attempt.attemptNumber}`} onClick={() => void copy()}>
          <Copy data-icon="inline-start" aria-hidden="true" />Copy diagnostics
        </Button>
      </div>
      {(started || finished || elapsed) && <p className="text-xs tabular-nums text-[var(--body)]">
        {[started ? `Started ${started}` : finished ? `Finished ${finished}` : null, elapsed].filter(Boolean).join(" · ")}
      </p>}
      {models.length > 0 && <p className="break-words text-xs text-[var(--body)]">Confirmed {models.length === 1 ? "model" : "models"}: {models.join(", ")}</p>}
      {attempt.workerId && <p className="break-all text-xs text-[var(--body)]">Worker ID: <span className="font-mono">{attempt.workerId}</span></p>}
      {attempt.diagnosis && ["failed", "needs_human", "cancelled"].includes(attempt.status) && <p className="break-words text-sm text-[var(--body)]">{attempt.diagnosis.length > 240 ? `${attempt.diagnosis.slice(0, 240)}…` : attempt.diagnosis}</p>}
      <p role="status" className="text-xs text-[var(--body)]">{feedback}</p>
      {showDiagnostics && <RepairDisclosure title="Diagnostics"><pre tabIndex={0} aria-label={`Diagnostics for attempt #${attempt.attemptNumber}`} className="max-h-80 overflow-auto whitespace-pre-wrap break-words font-mono text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--ring)]">{diagnostics}</pre></RepairDisclosure>}
    </li>
  );
}

export function RepairAttemptHistory({ job }: { job: AutomationRepairJob }) {
  const [now, setNow] = useState<number | null>(null);
  const active = job.attempts?.some((attempt) => attempt.status === "running" && !attempt.finishedAt);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(interval);
  }, [active]);
  const events = job.events ?? [];
  const milestones = repairActivityMilestones(events);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {job.attempts?.length ? <ol aria-label="Attempt summaries" className="flex min-w-0 flex-col gap-4">
        {job.attempts.map((attempt) => <AttemptSummary key={attempt.id ?? attempt.attemptNumber} job={job} attempt={attempt} now={now} />)}
      </ol> : null}
      {milestones.length > 0 && <section className="flex flex-col gap-2" aria-label="Activity milestones">
        <h4 className="text-sm font-medium">Activity</h4>
        <ol className="flex flex-col gap-2 border-l border-[var(--hairline)] pl-3">
          {milestones.map(({ event, label }) => <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
            <span className="min-w-0 break-words">{label.length > 160 ? `${label.slice(0, 160)}…` : label}</span>
            {timestamp(event.createdAt) && <time dateTime={validDate(event.createdAt)!.toISOString()} className="text-xs tabular-nums text-[var(--body)]">{timestamp(event.createdAt)}</time>}
          </li>)}
        </ol>
      </section>}
      {events.length > 0 && <RepairDisclosure title="All activity" count={events.length}>
        <ol className="flex flex-col gap-2 text-xs text-[var(--body)]">{events.map((event) => <li key={event.id} className="break-words">{event.message}{timestamp(event.createdAt) && <time className="ml-2 tabular-nums" dateTime={validDate(event.createdAt)!.toISOString()}>{timestamp(event.createdAt)}</time>}</li>)}</ol>
      </RepairDisclosure>}
    </div>
  );
}
