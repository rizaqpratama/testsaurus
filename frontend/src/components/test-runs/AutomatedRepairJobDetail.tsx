"use client";

import { useRef } from "react";
import { permitsAutomationRepair, type TestRun } from "@/types";
import { ArrowDown, ExternalLink } from "lucide-react";
import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import type { AutomationRepairJob, AutomationRepairSettings } from "@/lib/api/automation-repairs";
import {
  relatedRepairs, automationFixRecommendedCount, repairFinding, repairHandoffMode,
  repairNextAction, repairReportPath, repairTitle, safeRepairPrUrl,
} from "@/lib/repair-handoff";
import { repairCaseSources, type RepairCase } from "@/lib/repair-case-presentation";
import { BuildRepairCaseOutcomes } from "./BuildRepairCaseOutcomes";
import { AutomatedRepairUsage } from "./AutomatedRepairUsage";
import { AutomatedRepairTriage } from "./AutomatedRepairTriage";
import { RepairDisclosure } from "./RepairDisclosure";
import { RepairAgentPrompt } from "./RepairAgentPrompt";
import { repairStatusClass, repairStatusLabel } from "./AutomatedRepairJobList";

function RepairSourceReferences({ item, job }: { item: Pick<RepairCase, "finding">; job: AutomationRepairJob }) {
  const sources = repairCaseSources(item, job);
  return sources.length ? <ul className="flex flex-col gap-2">{sources.map((source) => <li key={`${source.path}:${source.line}`}><a href={source.href} target="_blank" rel="noopener noreferrer" className="break-words text-xs underline underline-offset-4 hover:text-[var(--primary)]">{source.path}:{source.line} · inspected source</a></li>)}</ul> : null;
}

export function AutomatedRepairJobDetail({
  run, job, jobs = [], settings, publishing, canManage = true, onPublish,
}: {
  run: TestRun;
  job: AutomationRepairJob | null;
  jobs?: AutomationRepairJob[];
  settings: AutomationRepairSettings | null;
  publishing: boolean;
  canManage?: boolean;
  onPublish: () => void;
}) {
  const handoff = useRef<HTMLDivElement>(null);
  if (!job) return null;
  const pr = safeRepairPrUrl(job);
  const recommended = automationFixRecommendedCount(job);
  const reviewReady = job.protocolVersion === 2 && job.status === "triaged"
    && job.progress?.complete !== false && !job.repairRequested && (recommended ?? 0) > 0;
  const canRequestPr = reviewReady || job.status === "patch_ready";
  const publishingPending = ["pending", "publishing"].includes(job.publicationStatus ?? "");
  const mode = repairHandoffMode(job);
  const related = relatedRepairs(job, jobs);
  const relatedPr = related.find((entry) => safeRepairPrUrl(entry.job));
  const showHandoff = () => {
    const details = handoff.current?.querySelector("details");
    if (details) {
      details.open = true;
      details.querySelector("summary")?.focus();
      details.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  };
  const summaryTitle = job.status === "queued" ? "Waiting for worker"
    : job.status === "running" ? (job.repairRequested ? "Preparing automation changes" : "Investigation in progress")
    : job.status === "failed" ? "Investigation could not finish"
    : job.status === "cancelled" ? "Investigation cancelled"
    : job.status === "needs_human" && job.repairRequested ? "No safe fix prepared"
    : job.status === "patch_ready" && job.progress?.prepared
      ? `${job.progress.prepared} ${job.progress.prepared === 1 ? "case has" : "cases have"} changes ready for review`
    : job.status === "triaged" && job.protocolVersion === 2 && !job.repairRequested && recommended !== undefined
      ? recommended ? `${recommended} automation ${recommended === 1 ? "fix" : "fixes"} recommended` : "No automation fix recommended"
    : repairTitle(job);

  return (
    <section aria-label="Selected repair report" className="flex min-w-0 flex-col gap-6 text-[var(--foreground)]">
      <div className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-lg font-semibold">{summaryTitle}</h2>
            <p aria-live="polite" className="mt-1 text-sm text-[var(--body)]">
              {job.progress
                ? `${job.progress.reviewed} of ${job.progress.totalFailures ?? job.progress.total} failures reviewed · ${job.progress.needsAction} need other action`
                : repairFinding(job)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge className={repairStatusClass(job.status, job.publicationStatus)}>{repairStatusLabel(job)}</Badge>
            {(pr || job.status === "patch_ready") && <Badge variant="outline">Not validated</Badge>}
          </div>
        </div>
        {Boolean(job.progress?.excluded) && <p role="status" className="text-sm text-[var(--body)]">
          {job.progress!.excluded} not investigated—{job.progress!.caseLimit}-case limit reached. Additional cases will not be processed automatically.
        </p>}
        {job.progress && job.progress.complete === false && ["failed", "cancelled"].includes(job.status) && <p className="text-sm text-[var(--body)]">Incomplete investigation. Some cases were not reviewed before the investigation stopped.</p>}
        <div className="flex flex-wrap items-center gap-2">
          {pr && <Button variant="cta" asChild><a href={pr} target="_blank" rel="noopener noreferrer">Review draft PR<ExternalLink data-icon="inline-end" aria-hidden="true" /></a></Button>}
          {canRequestPr && !pr && !publishingPending && (
            <Button type="button" variant="cta" disabled={
              !canManage || publishing || !run.repairAgentEnabled || !settings?.publishingConfigured ||
              (!reviewReady && !(job.protocolVersion === 2 ? job.progress?.complete && job.progress.prepared > 0 : permitsAutomationRepair(job.triage)))
            } onClick={onPublish}>
              {publishing ? "Queuing…" : job.publicationStatus === "failed" ? "Retry draft PR" : "Create draft PR"}
            </Button>
          )}
          {mode && (!publishingPending || pr) && (
            <Button type="button" variant={!pr && !canRequestPr ? "cta" : "outline"} onClick={showHandoff}>
              {mode === "validate" ? "Validate locally" : "Continue locally"}<ArrowDown data-icon="inline-end" aria-hidden="true" />
            </Button>
          )}
        </div>
        {!job.publicationError && <p className="text-sm text-[var(--body)]">{!pr && relatedPr ? "Check the related PR’s case coverage before continuing with this repair." : repairNextAction(job)}</p>}
        {!pr && relatedPr && <p className="text-sm"><Link href={repairReportPath({ ...relatedPr.job, executionIndex: job.executionIndex })} className="underline underline-offset-2">Repair #{relatedPr.job.id} has a recorded PR</Link> · {relatedPr.exactCases ? "Same cases; fixes may differ" : `${relatedPr.overlap} shared cases; coverage differs`}</p>}
        {job.status === "patch_ready" && !pr && publishingPending && <p role="status" className="text-sm text-[var(--body)]">
          {run.repairAgentEnabled ? "Publishing draft PR in the background…" : "Draft PR publication is paused while the repair agent is off for this run."}
        </p>}
        {canRequestPr && !pr && settings?.publishingConfigured === false ? (
          <Alert variant="destructive"><AlertTitle>Draft PR publishing unavailable</AlertTitle><AlertDescription>Ask the platform administrator to configure GitHub publishing, then retry. The generated fix is retained.{job.publicationError && <p>{job.publicationError}</p>}</AlertDescription></Alert>
        ) : job.publicationError ? (
          <Alert variant="destructive"><AlertTitle>{job.repairRequested && job.status === "needs_human" ? "Fix preparation blocked" : "Draft PR publication failed"}</AlertTitle><AlertDescription>{job.publicationError}</AlertDescription></Alert>
        ) : null}
        {job.status === "cancelled" && !pr ? <p className="text-sm text-[var(--body)]">This investigation was cancelled and cannot resume. Review its saved findings or continue locally. Use a new build for a new investigation.</p>
          : !run.repairAgentEnabled && !pr && <p className="text-sm text-[var(--body)]">Repair is off for this run. Enable it in run settings to resume queued investigations or pending PR publication. Cancelled investigations cannot resume.</p>}
        {job.status === "queued" && settings?.workerOnline === false && <p className="text-sm text-[var(--body)]">Worker offline. Start the worker service to process this queue.</p>}
      </div>
      <BuildRepairCaseOutcomes job={job} />
      <div ref={handoff} className="scroll-mt-6"><RepairAgentPrompt key={job.id} job={job} /></div>
      <div className="flex flex-col gap-4">
        <RepairDisclosure title="Investigation details">
          <div className="flex flex-col gap-4">
            {job.triage && <AutomatedRepairTriage triage={job.triage} />}
            {job.triage && <RepairSourceReferences item={{ finding: job.triage }} job={job} />}
            {job.errorMessage && job.errorMessage !== job.publicationError && <p className="whitespace-pre-wrap break-words text-sm">{job.errorMessage}</p>}
            {job.historicalJobs?.length ? <RepairDisclosure title="Historical investigations"><div className="flex flex-col gap-3">{job.historicalJobs.map((entry) => <div key={entry.id}><p className="text-sm font-medium">Investigation #{entry.id} · {entry.status}</p><p className="whitespace-pre-wrap break-words text-sm text-[var(--body)]">{entry.diagnosis ?? 'No recorded diagnosis.'}</p></div>)}</div></RepairDisclosure> : null}
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[var(--muted-foreground)]">
                  Inspected baseline
                </dt>
                <dd className="break-words text-xs">
                  {job.sourceBranch ?? "Not recorded"} ·{" "}
                  {job.sourceCommit ?? "Awaiting checkout"}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--muted-foreground)]">
                  Failed execution revision
                </dt>
                <dd className="break-words text-xs">
                  {job.executionCommit ?? "Not recorded"}
                </dd>
              </div>
            </dl>
            <AutomatedRepairUsage job={job} />
            {job.result?.changeSummary && <div className="flex flex-col gap-2"><h3 className="text-sm font-semibold">Prepared change</h3><p className="whitespace-pre-wrap break-words text-sm">{job.result.changeSummary}</p></div>}
            {job.result?.proposedClassification && (
              <p className="text-sm">
                Report classification:{" "}
                {job.result.proposedClassification.replaceAll("_", " ")}
              </p>
            )}
            {job.result?.changedPaths?.length ? (
              <div>
                <h3 className="text-sm font-semibold">Changed files</h3>
                <ul className="mt-2 flex flex-col gap-1 text-sm">
                  {job.result.changedPaths.map((path) => (
                    <li key={path} className="break-words text-xs">
                      {path}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {job.diagnosis && job.diagnosis !== repairFinding(job) && (
              <div>
                <h3 className="mb-2 text-sm font-semibold">Worker outcome</h3>
                <p className="whitespace-pre-wrap break-words text-sm">
                  {job.diagnosis}
                </p>
              </div>
            )}
          </div>
        <RepairDisclosure title="History" count={job.attempts?.length}>
          <div className="flex flex-col gap-4">
            {related.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold">
                  Related investigations
                </h3>
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                  Shared cases do not establish equivalent fixes or PR coverage.
                </p>
                <ul className="mt-2 flex flex-col gap-2 text-sm">
                  {related.map(({ job: other, exactCases, overlap }) => (
                    <li key={other.id}>
                      <Link
                        href={repairReportPath({
                          ...other,
                          executionIndex: job.executionIndex,
                        })}
                        className="underline underline-offset-2"
                      >
                        Repair #{other.id}
                      </Link>{" "}
                      · {exactCases ? "Same cases" : `${overlap} shared cases`}{" "}
                      ·{" "}
                      {other.sourceCommit === job.sourceCommit
                        ? "Same baseline"
                        : "Different or unknown baseline"}{" "}
                      · {repairStatusLabel(other)}
                      {safeRepairPrUrl(other) && (
                        <>
                          {" "}
                          ·{" "}
                          <a
                            className="underline underline-offset-2"
                            href={safeRepairPrUrl(other)!}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            View recorded PR
                          </a>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <ol className="flex flex-col gap-3">
              {job.attempts?.map((attempt) => (
                <li
                  key={attempt.id ?? attempt.attemptNumber}
                  className="text-sm"
                >
                  <p className="font-medium">
                    <span>Attempt #{attempt.attemptNumber}</span> ·{" "}
                    {attempt.status.replaceAll("_", " ")}
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                    {attempt.startedAt
                      ? new Date(attempt.startedAt).toLocaleString()
                      : "Start not recorded"}{" "}
                    ·{" "}
                    {attempt.finishedAt
                      ? new Date(attempt.finishedAt).toLocaleString()
                      : "Not finished"}
                  </p>
                  <RepairDisclosure title="Worker details">
                    <dl className="grid gap-3 text-xs text-[var(--body)] sm:grid-cols-2 [&_dd]:break-words">
                      <div>
                        <dt>Worker</dt>
                        <dd>{attempt.workerId ?? "Not recorded"}</dd>
                      </div>
                      <div>
                        <dt>Source</dt>
                        <dd className="break-words">
                          {attempt.sourceCommit ?? "Not recorded"}
                        </dd>
                      </div>
                      <div>
                        <dt>Session</dt>
                        <dd>{attempt.sessionId ?? "Not recorded"}</dd>
                      </div>
                      {Object.entries(attempt.runtimeMetadata ?? {}).filter(([key])=>key!=='executions').map(
                        ([key, value]) => (
                          <div key={key}>
                            <dt>{key}</dt>
                            <dd>{value == null ? 'Not recorded' : typeof value==='object' ? JSON.stringify(value) : String(value)}</dd>
                          </div>
                        ),
                      )}
                    </dl>
                    {attempt.runtimeMetadata?.executions?.length ? <ul aria-label="Provider executions" className="mt-3 flex flex-col gap-2 text-xs">
                      {attempt.runtimeMetadata.executions.map(execution=><li key={execution.id}>
                        OpenCode · {execution.provider === 'google' ? 'Google Gemini' : execution.provider === 'deepseek' ? 'DeepSeek' : execution.provider === 'opencode' ? 'OpenCode Free' : 'Cursor'} · Requested model: {execution.requestedModel}
                        {' · '}{execution.phase} group {execution.batch+1} · {execution.status}
                        {execution.failureKind ? ` · ${execution.failureKind}` : ''}
                        {execution.usage ? '' : ' · Usage unavailable'}
                      </li>)}
                    </ul> : null}
                  </RepairDisclosure>
                  {attempt.diagnosis && (
                    <p className="mt-2 whitespace-pre-wrap break-words">
                      {attempt.diagnosis}
                    </p>
                  )}
                </li>
              ))}
            </ol>
            <RepairDisclosure title="Activity" count={job.events?.length}>
              <ol className="flex flex-col gap-2 text-sm">
                {job.events?.map((event) => (
                  <li key={event.id} className="break-words">
                    {event.message}{" "}
                    <time className="text-xs text-[var(--muted-foreground)]">
                      {new Date(event.createdAt).toLocaleString()}
                    </time>
                  </li>
                ))}
              </ol>
            </RepairDisclosure>
          </div>
        </RepairDisclosure>
        </RepairDisclosure>
      </div>
    </section>
  );
}
