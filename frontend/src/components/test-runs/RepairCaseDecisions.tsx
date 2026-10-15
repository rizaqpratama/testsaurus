'use client';
import type { AutomationRepairJobView } from '@testsaurus/shared';
import { RepairDisclosure } from './RepairDisclosure';
export function RepairCaseDecisions({ job }: { job: AutomationRepairJobView }) {
  if (!job.triage?.cases?.length) return null;
  return (
    <section aria-label="Case decisions" className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">Case decisions</h3>
      {job.decisionContext?.context && (
        <p className="text-xs text-[var(--muted-foreground)]">
          {job.decisionContext.context.label} ·{' '}
          {job.decisionContext.context.applicability} · Context{' '}
          {job.decisionContext.context.revision.slice(0, 12)}
        </p>
      )}
      {job.triage.cases.map((c) => {
        const comparison = job.decisionContext?.comparisons.find(
          (h) => h.itemId === c.itemId,
        );
        return (
          <article
            key={c.itemId}
            className="rounded-[var(--rounded-md)] border border-[var(--hairline)] p-4"
          >
            <h4 className="text-sm font-medium">
              {job.decisionContext?.sources.find(
                (s) => s.id === `case:${c.itemId}`,
              )?.title ?? `Case ${c.itemId}`}{' '}
              · {c.action.replaceAll('_', ' ')}
            </h4>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[var(--muted-foreground)]">Expected</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words">
                  {c.expectedBehavior || 'Not established'}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--muted-foreground)]">Observed</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words">
                  {c.observedBehavior}
                </dd>
              </div>
            </dl>
            <h5 className="mt-3 text-xs font-medium text-[var(--muted-foreground)]">
              Why this diagnosis
            </h5>
            <p className="mt-1 text-sm">
              {c.whyAutomationIsWrong ||
                'An automation defect has not been established.'}
            </p>
            <p className="mt-2 text-xs text-[var(--muted-foreground)]">
              Intent impact: {c.intentImpact} · {c.cause.replaceAll('_', ' ')} ·{' '}
              {c.confidence} model confidence · Baseline:{' '}
              {c.baselineState.replaceAll('_', ' ')} · Repeatability:{' '}
              {c.repeatability.replaceAll('_', ' ')}
            </p>
            <div className="mt-3">
              <RepairDisclosure title="Last comparable pass and expectation sources">
                {comparison && (
                  <div className="text-xs">
                    <p>
                      {comparison.lastPassingExecutionId
                        ? `Passing ${comparison.lastPassingExecutionIndex ? `build #${comparison.lastPassingExecutionIndex}` : `execution ${comparison.lastPassingExecutionId}`} · ${comparison.comparable ? 'matching recorded automation context' : 'partial comparison'}`
                        : 'No preceding comparable passing execution'}
                    </p>
                    <p className="mt-1 font-mono">
                      {comparison.lastPassingCommit}
                    </p>
                    {[...comparison.differences, ...comparison.missing].map(
                      (m) => (
                        <p
                          key={m}
                          className="mt-1 text-[var(--muted-foreground)]"
                        >
                          {m}
                        </p>
                      ),
                    )}
                  </div>
                )}
                {c.expectationCitations.map((citation, i) => (
                  <blockquote
                    key={i}
                    className="mt-3 border-l-2 border-[var(--hairline)] pl-3 text-xs"
                  >
                    <p>
                      {job.decisionContext?.sources.find(
                        (s) => s.id === citation.sourceId,
                      )?.title ?? citation.sourceId}{' '}
                      · {citation.sourceId}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">{citation.quote}</p>
                  </blockquote>
                ))}
                {c.evidence.map((m, i) => (
                  <p key={`evidence-${i}`} className="mt-2 text-xs">
                    Observation: {m}
                  </p>
                ))}
                {c.limitations.map((m, i) => (
                  <p
                    key={i}
                    className="mt-2 text-xs text-[var(--muted-foreground)]"
                  >
                    {m}
                  </p>
                ))}
              </RepairDisclosure>
            </div>
          </article>
        );
      })}
      {job.decisionContext?.limitations.map((m, i) => (
        <p
          key={`context-${i}`}
          className="text-xs text-[var(--muted-foreground)]"
        >
          {m}
        </p>
      ))}
      {job.decisionContext?.sources
        .filter((s) => s.truncated)
        .map((s) => (
          <p key={s.id} className="text-xs text-[var(--muted-foreground)]">
            {s.title}: only a bounded excerpt was supplied.
          </p>
        ))}
    </section>
  );
}
