"use client";
import { BuildRepairCaseOutcomes } from "./BuildRepairCaseOutcomes";

import { useRef } from "react";
import {
  permitsAutomationRepair,
  validRepairSourceReference,
} from "@/types";
import { ArrowDown, ExternalLink, ShieldAlert } from "lucide-react";
import Link from "next/link";
import type { TestRun } from "@/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import type {
  AutomationRepairJob,
  AutomationRepairSettings,
} from "@/lib/api/automation-repairs";
import {
  relatedRepairs,
  automationFixRecommendedCount,
  repairFinding,
  repairNextAction,
  repairReportPath,
  repairTitle,
  safeRepairArtifactPath,
  safeRepairPrUrl,
} from "@/lib/repair-handoff";
import { AutomatedRepairUsage } from "./AutomatedRepairUsage";
import { AutomatedRepairTriage } from "./AutomatedRepairTriage";
import { RepairDisclosure } from "./RepairDisclosure";
import { RepairAgentPrompt } from "./RepairAgentPrompt";
import { repairStatusClass, repairStatusLabel } from "./AutomatedRepairJobList";

export function AutomatedRepairJobDetail({
  run,
  job,
  jobs = [],
  settings,
  publishing,
  canManage = true,
  onPublish,
}: {
  run: TestRun;
  job: AutomationRepairJob | null;
  jobs?: AutomationRepairJob[];
  settings: AutomationRepairSettings | null;
  publishing: boolean;
  canManage?: boolean;
  onPublish: () => void;
}) {
  const evidence = useRef<HTMLDetailsElement>(null);
  const cases = useRef<HTMLDivElement>(null);
  const validation = useRef<HTMLDivElement>(null);
  if (!job) return null;
  const pr = safeRepairPrUrl(job);
  const reviewReady = job.protocolVersion === 2 && job.status === 'triaged'
    && job.progress?.complete !== false && !job.repairRequested
    && (automationFixRecommendedCount(job) ?? 0) > 0;
  const canRequestPr = reviewReady || job.status === 'patch_ready';
  const publishingPending = ["pending", "publishing"].includes(
    job.publicationStatus ?? "",
  );
  const related = relatedRepairs(job, jobs);
  const relatedPr = related.find((entry) => safeRepairPrUrl(entry.job));
  const showEvidence = () => {
    if (job.protocolVersion === 2 && job.cases?.length) {
      cases.current?.focus();
      cases.current?.scrollIntoView({ block: "start", behavior: "instant" });
      return;
    }
    if (evidence.current) {
      evidence.current.open = true;
      evidence.current.querySelector("summary")?.focus();
      evidence.current.scrollIntoView({
        block: "nearest",
        behavior: "instant",
      });
    }
  };
  return (
    <section
      aria-label="Selected repair report"
      className="min-w-0 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4 text-[var(--foreground)] sm:p-5"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="break-words text-lg font-semibold">
              {repairTitle(job)}
            </h2>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Repair #{job.id} · {job.caseCount ?? job.cases?.length ?? "Unknown number of"}{" "}
              affected {job.cases?.length === 1 ? "case" : "cases"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge
              className={repairStatusClass(job.status, job.publicationStatus)}
            >
              {repairStatusLabel(job)}
            </Badge>
            <Badge variant="outline"><ShieldAlert aria-hidden="true" />Not validated</Badge>
          </div>
        </div>
        <section
          aria-label="Job outcome"
          aria-live="polite"
          className="flex flex-col gap-2"
        >
          {!(job.progress && job.status === "patch_ready") && <p className="text-sm leading-relaxed">{repairFinding(job)}</p>}
          {job.result?.changeSummary && (
            <p className="text-sm leading-relaxed">
              <span className="font-medium">Prepared change: </span>
              {job.result.changeSummary}
            </p>
          )}
        </section>
        {job.progress && (
          <dl aria-label="Investigation progress" className="grid grid-cols-2 gap-3 rounded-[var(--rounded-md)] bg-[var(--canvas-soft)] p-4 sm:grid-cols-4">
            {[
              ["Reviewed", `${job.progress.reviewed} / ${job.progress.total}`],
              ["Changes prepared", job.progress.prepared],
              ["Need other action", job.progress.needsAction],
              ["Not reviewed", (job.progress.unprocessed ?? 0) + (job.progress.excluded ?? 0)],
            ].map(([label, value]) => (
              <div key={label} className="flex flex-col gap-1">
                <dt className="text-xs text-[var(--body)]">{label}</dt>
                <dd className="text-2xl tabular-nums tracking-tight">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {job.protocolVersion !== 2 && job.cases?.length ? (
          <div
            className="flex flex-wrap gap-x-4 gap-y-2 text-sm"
            aria-label="Affected cases"
          >
            {job.cases.slice(0, 3).map((item) => (
              <span key={item.itemId} className="min-w-0 break-words">
                {item.resultsPath ? (
                  <Link
                    className="underline underline-offset-2"
                    href={item.resultsPath}
                  >
                    {item.refId} · {item.title}
                  </Link>
                ) : (
                  `${item.refId} · ${item.title}`
                )}
              </span>
            ))}
            {job.cases.length > 3 && (
              <span className="text-[var(--muted-foreground)]">
                +{job.cases.length - 3} more in evidence
              </span>
            )}
          </div>
        ) : null}
        {!pr && <p className="text-sm text-[var(--muted-foreground)]">
          {!pr && relatedPr
            ? "Check the related PR’s case coverage before continuing with this repair."
            : repairNextAction(job)}
        </p>}
        {!pr && relatedPr && (
          <p className="text-sm">
            <Link
              href={repairReportPath({
                ...relatedPr.job,
                executionIndex: job.executionIndex,
              })}
              className="underline underline-offset-2"
            >
              Repair #{relatedPr.job.id} has a recorded PR
            </Link>{" "}
            ·{" "}
            {relatedPr.exactCases
              ? "Same cases; fixes may differ"
              : `${relatedPr.overlap} shared cases; coverage differs`}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {pr && (
            <Button variant="cta" asChild>
              <a href={pr} target="_blank" rel="noopener noreferrer">
                View draft PR
                <ExternalLink data-icon="inline-end" aria-hidden="true" />
              </a>
            </Button>
          )}
          {canRequestPr && !pr && !publishingPending && (
            <Button
              type="button"
              variant="cta"
              disabled={
                !canManage || publishing ||
                !run.repairAgentEnabled ||
                !settings?.publishingConfigured ||
                (!reviewReady && !(job.protocolVersion === 2 ? job.progress?.complete && job.progress.prepared > 0 : permitsAutomationRepair(job.triage)))
              }
              onClick={onPublish}
            >
              {publishing
                ? "Queuing…"
                : job.publicationStatus === "failed"
                  ? "Retry draft PR"
                  : "Create draft PR"}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={showEvidence}>
            View evidence
          </Button>
          {pr && (
            <Button type="button" variant="outline" onClick={() => {
              const details = validation.current?.querySelector("details");
              if (details) {
                details.open = true;
                details.querySelector("summary")?.focus();
                details.scrollIntoView({ block: "nearest", behavior: "instant" });
              }
            }}>
              Validate locally<ArrowDown data-icon="inline-end" aria-hidden="true" />
            </Button>
          )}
        </div>
        {pr && (
          <Alert role="status">
            <AlertTitle><span className="flex items-center gap-2"><ShieldAlert aria-hidden="true" className="size-4 shrink-0" />Prepared changes still need validation</span></AlertTitle>
            <AlertDescription>Review the draft PR, then rerun the affected scenarios on its branch. Agent confidence does not confirm that a test passes.</AlertDescription>
          </Alert>
        )}
        {job.status === "patch_ready" && !pr && publishingPending && (
          <p role="status" className="text-sm text-[var(--muted-foreground)]">
            {run.repairAgentEnabled
              ? "Publishing draft PR in the background…"
              : "Draft PR publication is paused while the repair agent is off for this run."}
          </p>
        )}
        {canRequestPr &&
          !pr &&
          settings?.publishingConfigured === false && (
            <Alert variant="destructive">
              <AlertTitle>Draft PR publishing unavailable</AlertTitle>
              <AlertDescription>
                Ask the platform administrator to configure GitHub publishing,
                then retry. The generated fix is retained.
              </AlertDescription>
            </Alert>
          )}
        {job.publicationError && (
          <Alert variant="destructive">
            <AlertTitle>{job.repairRequested && job.status === 'needs_human' ? 'Fix preparation blocked' : 'Draft PR publication failed'}</AlertTitle>
            <AlertDescription>{job.publicationError}</AlertDescription>
          </Alert>
        )}
        {job.status === 'cancelled' && !pr ? (
          <p className="text-sm text-[var(--muted-foreground)]">
            This investigation was cancelled and cannot resume. Review its saved
            findings or continue locally. Use a new build for a new investigation.
          </p>
        ) : !run.repairAgentEnabled && !pr && (
          <p className="text-sm text-[var(--muted-foreground)]">
            Repair is off for this run. Enable it in run settings to resume queued
            investigations or pending PR publication. Cancelled investigations
            cannot resume.
          </p>
        )}
        {job.status === "queued" && settings?.workerOnline === false && (
          <p className="text-sm text-[var(--muted-foreground)]">
            Worker offline. Start the worker service to process this queue.
          </p>
        )}
        {job.progress && !job.progress.complete && ["failed", "cancelled"].includes(job.status) && <p className="text-sm text-[var(--body)]">Incomplete investigation. Some cases were not reviewed before the investigation stopped.</p>}
        {Boolean(job.progress?.excluded) && <p role="status" className="text-sm text-[var(--muted-foreground)]">
          {job.progress!.reviewed} of {job.progress!.totalFailures} failures investigated. {job.progress!.excluded} not investigated—{job.progress!.caseLimit}-case limit reached. Additional cases will not be processed automatically.
        </p>}
        <div ref={cases} tabIndex={-1} className="scroll-mt-6 outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
          <BuildRepairCaseOutcomes job={job} />
        </div>
        <RepairDisclosure title={job.protocolVersion === 2 && job.cases?.length ? "Build summary" : "Evidence and analysis"} detailsRef={evidence}>
          <div className="flex flex-col gap-5">
            {job.triage ? (
              <AutomatedRepairTriage triage={job.triage} />
            ) : (
              <p className="whitespace-pre-wrap break-words text-sm">
                {job.errorMessage ??
                  job.diagnosis ??
                  "No diagnosis has been recorded."}
              </p>
            )}
            {job.result?.changeSummary && (
              <div>
                <h3 className="mb-2 text-sm font-semibold">Prepared change</h3>
                <p className="text-sm">{job.result.changeSummary}</p>
              </div>
            )}
            {job.protocolVersion !== 2 && job.cases?.map((item) => (
              <div key={item.itemId} className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold">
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
                </h3>
                {item.errorLog && (
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {item.errorLog}
                  </p>
                )}
                <ul className="flex flex-col gap-2 text-sm">
                  {item.artifacts.map((artifact) => (
                    <li key={artifact.id}>
                      {safeRepairArtifactPath(artifact.path) ? (
                        <a
                          href={artifact.path!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-2"
                        >
                          {artifact.mimeType.startsWith("image/")
                            ? "View screenshot"
                            : "View evidence"}{" "}
                          · {artifact.name}
                        </a>
                      ) : (
                        <span className="text-[var(--muted-foreground)]">
                          {artifact.name} · unavailable
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {job.triage?.sourceReferences
              ?.filter(validRepairSourceReference)
              .map(
                (ref) =>
                  /^[a-f\d]{40,64}$/i.test(job.sourceCommit ?? "") && (
                    <a
                      key={`${ref.path}:${ref.line}`}
                      className="break-words text-sm underline underline-offset-2"
                      target="_blank"
                      rel="noopener noreferrer"
                      href={`https://github.com/${job.repositoryOwner}/${job.repositoryName}/blob/${job.sourceCommit}/${ref.path}#L${ref.line}`}
                    >
                      {ref.path}:{ref.line} · inspected source
                    </a>
                  ),
              )}
          </div>
        </RepairDisclosure>
        {job.historicalJobs?.length ? <RepairDisclosure title="Historical investigations"><div className="flex flex-col gap-3">{job.historicalJobs.map((entry) => <div key={entry.id}><p className="text-sm font-medium">Investigation #{entry.id} · {entry.status}</p><p className="text-sm text-[var(--muted-foreground)]">{entry.diagnosis ?? 'No recorded diagnosis.'}</p></div>)}</div></RepairDisclosure> : null}
        <div ref={validation} className="scroll-mt-6"><RepairAgentPrompt key={job.id} job={job} /></div>
        <RepairDisclosure title="Technical details">
          <div className="flex flex-col gap-4">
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
            {job.diagnosis && (
              <div>
                <h3 className="mb-2 text-sm font-semibold">Worker outcome</h3>
                <p className="whitespace-pre-wrap break-words text-sm">
                  {job.diagnosis}
                </p>
              </div>
            )}
          </div>
        </RepairDisclosure>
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
      </div>
    </section>
  );
}
