'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { ReportAttachment, ReportFixture, ReportScenarioAttempt, ReportScenarioDetail, ReportStep } from '@/types';
import { testRunReportsApi } from '@/lib/api/test-run-reports';
import { displayReportDiagnostic, formatDuration, formatTimestamp, OutcomeBadge, safeExternalHref } from './ReportPrimitives';

const SAFE_RASTER_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);
const SAFE_TEXT_TYPES = new Set(['text/plain', 'application/json', 'text/json']);
const MAX_TEXT_PREVIEW_BYTES = 256 * 1024;
const MAX_RASTER_PREVIEW_BYTES = 10 * 1024 * 1024;

function safeFilename(filename: string, fallback: string): string {
  const leaf = filename.split(/[\\/]/).pop()?.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return leaf && leaf !== '.' && leaf !== '..' ? leaf : fallback;
}

function ReportAttachmentPreview({
  attachment,
  projectId,
  runId,
  build,
  generation,
}: {
  attachment: ReportAttachment;
  projectId: number;
  runId: number;
  build: number;
  generation: string;
}) {
  const mimeType = attachment.mimeType.toLowerCase().split(';')[0].trim();
  const canPreviewImage = SAFE_RASTER_TYPES.has(mimeType);
  const canPreviewText = SAFE_TEXT_TYPES.has(mimeType);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [previewRequested, setPreviewRequested] = useState(false);
  const [previewState, setPreviewState] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setPreviewUrl(null);
    setText(null);
    setError(null);
    if (!attachment.available || (!canPreviewImage && !canPreviewText)) {
      setPreviewState('unavailable');
      return () => { active = false; };
    }
    if (!previewRequested) {
      setPreviewState('idle');
      return () => { active = false; };
    }
    if ((canPreviewText && attachment.size != null && attachment.size > MAX_TEXT_PREVIEW_BYTES) ||
        (canPreviewImage && attachment.size != null && attachment.size > MAX_RASTER_PREVIEW_BYTES)) {
      setPreviewState('unavailable');
      return () => { active = false; };
    }

    setPreviewState('loading');
    testRunReportsApi.attachment(projectId, runId, attachment.id, { build, generation })
      .then(({ blob }) => {
        if (!active) return;
        if (blob.size > MAX_TEXT_PREVIEW_BYTES && canPreviewText) {
          setPreviewState('unavailable');
          return;
        }
        if (canPreviewImage) {
          if (blob.size > MAX_RASTER_PREVIEW_BYTES) {
            setPreviewState('unavailable');
            return;
          }
          const responseType = blob.type.toLowerCase().split(';')[0].trim();
          if (!SAFE_RASTER_TYPES.has(responseType) || responseType !== mimeType) {
            setPreviewState('unavailable');
            return;
          }
          objectUrl = URL.createObjectURL(blob);
          setPreviewUrl(objectUrl);
          setPreviewState('ready');
          return;
        }
        return blob.text().then((content) => {
          if (!active) return;
          setText(content);
          setPreviewState('ready');
        });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setPreviewState('unavailable');
        setError(cause instanceof Error ? cause.message : 'Preview could not be loaded.');
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.available, attachment.id, attachment.size, build, canPreviewImage, canPreviewText, generation, mimeType, previewRequested, projectId, runId]);

  const download = async () => {
    setDownloading(true);
    setError(null);
    try {
      const { blob, filename } = await testRunReportsApi.attachment(projectId, runId, attachment.id, { build, generation });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = safeFilename(filename, attachment.name || 'report-attachment');
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Attachment download failed.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-[var(--ink)]">{attachment.name}</p>
          <p className="text-xs text-[var(--muted-foreground)]">
            {attachment.size == null ? 'Size unavailable' : `${(attachment.size / 1024).toFixed(1)} KB`} · {mimeType || 'Unknown type'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void download()}
          disabled={!attachment.available || downloading}
          className="rounded-[var(--rounded-sm)] border border-[var(--hairline-strong)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-card)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {downloading ? 'Preparing…' : 'Download'}
        </button>
        {(canPreviewImage || canPreviewText) && attachment.available && (
          <button
            type="button"
            onClick={() => setPreviewRequested((value) => !value)}
            className="min-h-9 rounded-[var(--rounded-sm)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent)] hover:bg-[var(--surface-card)]"
          >
            {previewRequested ? 'Hide preview' : 'Preview'}
          </button>
        )}
      </div>
      {!attachment.available ? (
        <p className="mt-2 text-xs text-[var(--muted-foreground)]">This attachment is no longer available.</p>
      ) : !previewRequested ? null : previewState === 'loading' ? (
        <p className="mt-2 text-xs text-[var(--muted-foreground)]" role="status">Loading safe preview…</p>
      ) : previewUrl ? (
        <div className="relative mt-3 max-h-80 overflow-hidden rounded border border-[var(--hairline)] bg-[var(--surface-card)]">
          <Image src={previewUrl} alt={attachment.name} width={960} height={640} unoptimized className="max-h-80 w-full object-contain" />
        </div>
      ) : text != null ? (
        <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded border border-[var(--hairline)] bg-[var(--surface-card)] p-3 font-[var(--font-code)] text-xs text-[var(--body)]">{text}</pre>
      ) : previewState === 'unavailable' && (canPreviewImage || canPreviewText) ? (
        <p className="mt-2 text-xs text-[var(--muted-foreground)]">A safe preview is unavailable. Download the file to inspect it.</p>
      ) : (
        <p className="mt-2 text-xs text-[var(--muted-foreground)]">Preview is disabled for this file type. Download it to inspect it.</p>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-[var(--destructive)]">{error}</p>}
    </div>
  );
}

function AttachmentList({
  attachments,
  projectId,
  runId,
  build,
  generation,
}: {
  attachments: ReportAttachment[];
  projectId: number;
  runId: number;
  build: number;
  generation: string;
}) {
  if (attachments.length === 0) return null;
  return (
    <div className="mt-3 space-y-2" aria-label="Attachments">
      {attachments.map((attachment) => (
        <ReportAttachmentPreview
          key={attachment.id}
          attachment={attachment}
          projectId={projectId}
          runId={runId}
          build={build}
          generation={generation}
        />
      ))}
    </div>
  );
}

function StepView({
  step,
  depth = 0,
  projectId,
  runId,
  build,
  generation,
}: {
  step: ReportStep;
  depth?: number;
  projectId: number;
  runId: number;
  build: number;
  generation: string;
}) {
  const visibleParameters = step.parameters.filter((parameter) => !parameter.excluded);
  const hasDetail = Boolean(step.message || step.trace || visibleParameters.length || step.attachments.length || step.steps.length);
  const statusColor = step.status === 'passed'
    ? 'text-[var(--semantic-success)]'
    : step.status === 'failed' || step.status === 'broken'
      ? 'text-[var(--semantic-error)]'
      : 'text-[var(--muted-foreground)]';
  const summary = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={`text-xs font-medium uppercase tracking-wide ${statusColor}`}>{step.status}</span>
      <span className="min-w-0 flex-1 text-sm text-[var(--ink)]">{step.name}</span>
      {step.durationMs != null && <span className="text-xs text-[var(--muted-foreground)]">{formatDuration(step.durationMs)}</span>}
    </div>
  );
  const body = (
    <div className="mt-2 space-y-2 border-l border-[var(--hairline-strong)] pl-3">
      {step.message && <p className="whitespace-pre-wrap break-words text-sm text-[var(--body)]">{step.message}</p>}
      {step.trace && <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded bg-[var(--canvas-soft)] p-2 font-[var(--font-code)] text-xs text-[var(--body)]">{step.trace}</pre>}
      {visibleParameters.length > 0 && (
        <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-3 gap-y-1 text-xs">
          {visibleParameters.map((parameter, index) => (
            <div key={`${parameter.name}-${index}`} className="contents">
              <dt className="truncate text-[var(--muted-foreground)]">{parameter.name}</dt>
              <dd className="break-words text-[var(--body)]">{parameter.mode === 'masked' ? '••••••' : parameter.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <AttachmentList attachments={step.attachments} projectId={projectId} runId={runId} build={build} generation={generation} />
      {step.steps.length > 0 && (
        <div className="space-y-2">
          {step.steps.map((child) => <StepView key={child.id} step={child} depth={depth + 1} projectId={projectId} runId={runId} build={build} generation={generation} />)}
        </div>
      )}
    </div>
  );

  return (
    <div className="rounded-[var(--rounded-sm)] border border-[var(--hairline-soft)] p-3" style={{ marginLeft: Math.min(depth, 4) * 8 }}>
      {hasDetail ? <details><summary className="cursor-pointer list-none">{summary}</summary>{body}</details> : summary}
    </div>
  );
}

function FixtureSection({
  fixture,
  projectId,
  runId,
  build,
  generation,
}: {
  fixture: ReportFixture;
  projectId: number;
  runId: number;
  build: number;
  generation: string;
}) {
  return (
    <details className="rounded-[var(--rounded-md)] border border-[var(--hairline)] p-3">
      <summary className="cursor-pointer text-sm font-medium text-[var(--ink)]">{fixture.name}</summary>
      <div className="mt-3 space-y-4">
        {(['before', 'after'] as const).map((phase) => (
          fixture[phase].length > 0 && (
            <section key={phase} aria-label={`${phase} fixture steps`}>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">{phase} steps</h4>
              <div className="space-y-2">
                {fixture[phase].map((step) => <StepView key={step.id} step={step} projectId={projectId} runId={runId} build={build} generation={generation} />)}
              </div>
            </section>
          )
        ))}
      </div>
    </details>
  );
}

function ScenarioAttempt({
  attempt,
  index,
  projectId,
  runId,
  build,
  generation,
}: {
  attempt: ReportScenarioAttempt;
  index: number;
  projectId: number;
  runId: number;
  build: number;
  generation: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const steps = attempt.steps ?? [];
  const fixtures = attempt.fixtures ?? [];
  const attachments = attempt.attachments ?? [];
  const hasEvidence = Boolean(attempt.message || attempt.trace || steps.length || fixtures.length || attachments.length);

  const summary = (
    <div className="flex flex-wrap items-center gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] p-3 text-sm">
      <span className="text-xs text-[var(--muted-foreground)]">Attempt {index + 1}</span>
      <OutcomeBadge outcome={attempt.status} />
      <span className="text-xs text-[var(--body)]">{formatTimestamp(attempt.start)}</span>
      <span className="ml-auto text-xs text-[var(--muted-foreground)]">{formatDuration(attempt.durationMs)}</span>
      {hasEvidence && <span className="text-xs font-medium text-[var(--accent)]">{expanded ? 'Hide evidence' : 'Inspect evidence'}</span>}
    </div>
  );

  return (
    <li>
      {hasEvidence ? (
        <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
          <summary className="cursor-pointer list-none">{summary}</summary>
          {expanded && (
            <div className="space-y-4 border-x border-b border-[var(--hairline)] px-3 pb-3 pt-4">
              {(attempt.message || attempt.trace) && (
                <section className="rounded-[var(--rounded-md)] border border-[var(--semantic-error)]/30 bg-[var(--semantic-error)]/5 p-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--semantic-error)]">Attempt failure details</h4>
                  {attempt.message && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-[var(--body)]">{attempt.message}</p>}
                  {attempt.trace && <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-words border-t border-[var(--semantic-error)]/20 pt-3 font-[var(--font-code)] text-xs text-[var(--body)]">{attempt.trace}</pre>}
                </section>
              )}
              {steps.length > 0 && (
                <section>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Attempt steps</h4>
                  <div className="space-y-2">
                    {steps.map((step) => <StepView key={step.id} step={step} projectId={projectId} runId={runId} build={build} generation={generation} />)}
                  </div>
                </section>
              )}
              {fixtures.length > 0 && (
                <section>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Attempt fixtures</h4>
                  <div className="space-y-2">
                    {fixtures.map((fixture) => <FixtureSection key={fixture.id} fixture={fixture} projectId={projectId} runId={runId} build={build} generation={generation} />)}
                  </div>
                </section>
              )}
              {attachments.length > 0 && (
                <section>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Attempt attachments</h4>
                  <AttachmentList attachments={attachments} projectId={projectId} runId={runId} build={build} generation={generation} />
                </section>
              )}
            </div>
          )}
        </details>
      ) : summary}
    </li>
  );
}

export default function ReportScenarioDetailPanel({
  detail,
  projectId,
  runId,
  build,
  generation,
  isPreviousEvidence,
  onClose,
}: {
  detail: ReportScenarioDetail | null;
  projectId: number;
  runId: number;
  build: number;
  generation: string;
  isPreviousEvidence: boolean;
  onClose: () => void;
}) {
  const safeLinks = useMemo(() => (detail?.links ?? []).map((link) => ({ ...link, href: safeExternalHref(link.url) })), [detail?.links]);
  const visibleParameters = (detail?.parameters ?? []).filter((parameter) => !parameter.excluded);

  if (!detail) {
    return (
      <section className="flex min-h-60 flex-col items-center justify-center rounded-[var(--rounded-lg)] border border-dashed border-[var(--hairline-strong)] p-6 text-center">
        <h2 className="text-base font-semibold text-[var(--ink)]">Scenario evidence</h2>
        <p className="mt-2 max-w-sm text-sm text-[var(--muted-foreground)]">Choose a scenario to inspect its attempts, steps, fixtures, and protected attachments.</p>
      </section>
    );
  }

  return (
    <article className="min-w-0 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
      <header className="border-b border-[var(--hairline)] p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {isPreviousEvidence && <span className="mb-2 inline-flex rounded-[var(--rounded-pill)] bg-[var(--semantic-warning)]/15 px-2.5 py-1 text-[11px] font-medium text-[var(--ink)]">Previous evidence</span>}
            <h2 className="break-words text-lg font-semibold text-[var(--ink)]">{detail.name}</h2>
            {detail.fullName && <p className="mt-1 break-words text-xs text-[var(--muted-foreground)]">{detail.fullName}</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-sm text-[var(--muted-foreground)] hover:bg-[var(--canvas-soft)] lg:hidden" aria-label="Close scenario evidence">Close</button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <OutcomeBadge outcome={detail.status} />
          <span className="rounded-[var(--rounded-pill)] bg-[var(--surface-strong)] px-2.5 py-1 text-xs text-[var(--body)]">
            {detail.attemptCount} attempt{detail.attemptCount === 1 ? '' : 's'}
          </span>
          <span className="text-xs text-[var(--muted-foreground)]">{formatDuration(detail.durationMs)}</span>
          {detail.mapping === 'matched' && detail.testCaseId != null ? (
            <Link href={`/projects/${projectId}/test-cases/${detail.testCaseId}`} className="text-xs font-medium text-[var(--accent)] hover:underline">View matched test case</Link>
          ) : (
            <span className="text-xs text-[var(--muted-foreground)]">
              {detail.mapping === 'ambiguous' ? 'Test case mapping is ambiguous' : 'No matching test case'}
            </span>
          )}
        </div>
        <dl className="mt-3 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
          <div className="flex gap-2"><dt className="text-[var(--muted-foreground)]">Started</dt><dd className="text-[var(--body)]">{formatTimestamp(detail.start)}</dd></div>
          <div className="flex gap-2"><dt className="text-[var(--muted-foreground)]">Finished</dt><dd className="text-[var(--body)]">{formatTimestamp(detail.stop)}</dd></div>
        </dl>
      </header>

      <div className="space-y-5 p-4 sm:p-5">
        {detail.description && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Description</h3>
            <p className="whitespace-pre-wrap break-words text-sm text-[var(--body)]">{detail.description}</p>
          </section>
        )}

        {detail.message && (
          <section className="rounded-[var(--rounded-md)] border border-[var(--semantic-error)]/30 bg-[var(--semantic-error)]/5 p-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--semantic-error)]">Failure message</h3>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm text-[var(--body)]">{detail.message}</p>
            {detail.trace && <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words border-t border-[var(--semantic-error)]/20 pt-3 font-[var(--font-code)] text-xs text-[var(--body)]">{detail.trace}</pre>}
          </section>
        )}

        {visibleParameters.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Parameters</h3>
            <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-3 gap-y-1 rounded-[var(--rounded-md)] border border-[var(--hairline)] p-3 text-sm">
              {visibleParameters.map((parameter, index) => (
                <div key={`${parameter.name}-${index}`} className="contents">
                  <dt className="truncate text-[var(--muted-foreground)]">{parameter.name}</dt>
                  <dd className="break-words text-[var(--body)]">{parameter.mode === 'masked' ? '••••••' : parameter.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {detail.labels.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Labels</h3>
            <div className="flex flex-wrap gap-2">
              {detail.labels.map((label, index) => (
                <span key={`${label.name}-${index}`} className="max-w-full rounded-[var(--rounded-sm)] border border-[var(--hairline)] px-2 py-1 text-xs text-[var(--body)]">
                  <span className="text-[var(--muted-foreground)]">{label.name}: </span>{label.value}
                </span>
              ))}
            </div>
          </section>
        )}

        {safeLinks.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Links</h3>
            <ul className="space-y-1 text-sm">
              {safeLinks.map((link, index) => (
                <li key={`${link.url}-${index}`}>
                  {link.href ? <a href={link.href} target={link.href.startsWith('mailto:') ? undefined : '_blank'} rel="noreferrer" className="break-all text-[var(--accent)] hover:underline">{link.name || link.url}</a> : <span className="break-all text-[var(--body)]">{link.name || link.url}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {(detail.suite.length > 0 || detail.tags.length > 0) && (
          <section className="flex flex-wrap gap-2">
            {detail.suite.length > 0 && <span className="text-xs text-[var(--muted-foreground)]">Suite: {detail.suite.join(' › ')}</span>}
            {detail.tags.map((tag) => <span key={tag} className="rounded-[var(--rounded-pill)] bg-[var(--surface-strong)] px-2 py-1 text-xs text-[var(--body)]">{tag}</span>)}
          </section>
        )}

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Steps</h3>
          {detail.steps.length > 0 ? (
            <div className="space-y-2">
              {detail.steps.map((step) => <StepView key={step.id} step={step} projectId={projectId} runId={runId} build={build} generation={generation} />)}
            </div>
          ) : <p className="rounded-[var(--rounded-md)] border border-dashed border-[var(--hairline-strong)] p-3 text-sm text-[var(--muted-foreground)]">No step details were retained for this scenario.</p>}
        </section>

        {detail.fixtures.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Fixtures</h3>
            <div className="space-y-2">
              {detail.fixtures.map((fixture) => <FixtureSection key={fixture.id} fixture={fixture} projectId={projectId} runId={runId} build={build} generation={generation} />)}
            </div>
          </section>
        )}

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Scenario attachments</h3>
          {detail.attachments.length > 0 ? (
            <AttachmentList attachments={detail.attachments} projectId={projectId} runId={runId} build={build} generation={generation} />
          ) : <p className="text-sm text-[var(--muted-foreground)]">No scenario-level attachments were retained.</p>}
        </section>

        {detail.attempts.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Attempts</h3>
            <ol className="space-y-2">
              {detail.attempts.map((attempt, index) => (
                <ScenarioAttempt key={attempt.id} attempt={attempt} index={index} projectId={projectId} runId={runId} build={build} generation={generation} />
              ))}
            </ol>
          </section>
        )}

        {detail.diagnostics.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Evidence notes</h3>
            <ul className="list-inside list-disc space-y-1 text-xs text-[var(--body)]">
              {detail.diagnostics.map((diagnostic, index) => <li key={`${index}-${diagnostic}`}>{displayReportDiagnostic(diagnostic)}</li>)}
            </ul>
          </section>
        )}
      </div>
    </article>
  );
}
