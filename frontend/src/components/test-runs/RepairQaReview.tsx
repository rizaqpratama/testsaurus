'use client';
import { useEffect, useState } from 'react';
import type {
  AutomationRepairJobView,
  RepairReviewVerdict,
} from '@testsaurus/shared';
import { automationRepairsApi } from '@/lib/api/automation-repairs';
import { supportsCaseRepair } from '@testsaurus/shared';
import Button from '@/components/ui/Button';
import { Field, FieldLabel } from '@/components/ui/Field';
import { RepairDisclosure } from './RepairDisclosure';
const control =
  'w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--background)] p-2 text-sm text-[var(--foreground)] focus-visible:outline-[var(--ring)]';
export function RepairQaReview({
  runId,
  job,
  onChanged,
}: {
  runId: number;
  job: AutomationRepairJobView;
  onChanged?: (job: AutomationRepairJobView) => void;
}) {
  const [verdict, setVerdict] = useState<RepairReviewVerdict>('need_evidence');
  const [explanation, setExplanation] = useState('');
  const [validation, setValidation] = useState<'not_run' | 'passed' | 'failed'>(
    'not_run',
  );
  const [validationNote, setValidationNote] = useState('');
  const [expected, setExpected] = useState('');
  const [basis, setBasis] = useState('');
  const [reuse, setReuse] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setSelected(
      job.failures?.map((f) => f.itemId) ??
        job.triage?.cases?.map((c) => c.itemId) ??
        [],
    );
    setExplanation('');
    setExpected('');
    setBasis('');
    setValidation('not_run');
    setValidationNote('');
    setReuse(false);
    setVerdict('need_evidence');
    setError('');
  }, [job.id, job.attemptCount, job.proposalDigest]);
  if (!job.proposalDigest) return null;
  const active =
    ['queued', 'running'].includes(job.status) ||
    ['pending', 'publishing'].includes(job.publicationStatus ?? '');
  const latest = job.reviews?.at(-1);
  async function submit(
    action: () => Promise<{ data: AutomationRepairJobView }>,
  ) {
    setBusy(true);
    setError('');
    try {
      const response = await action();
      onChanged?.(response.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save QA feedback');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label="QA review"
      className="flex flex-col gap-3 rounded-[var(--rounded-md)] border border-[var(--hairline)] p-4"
    >
      <h3 className="text-sm font-semibold">QA review</h3>
      <p className="text-xs text-[var(--muted-foreground)]">
        Review attempt {job.attemptCount}. Accepting a proposal, validating
        scenarios and merging its PR are separate decisions.
      </p>
      <p className="break-all font-mono text-xs text-[var(--muted-foreground)]">
        Recorded patch {job.proposalDigest.slice(0, 12)}
        {job.publicationCommit &&
          ` · ${job.publicationStatus === 'published' ? 'PR head' : 'Previous PR head'} ${job.publicationCommit.slice(0, 12)}`}
      </p>
      {job.publicationBlocked && (
        <p role="status" className="text-sm text-[var(--destructive)]">
          QA review has stopped further automatic publication.
        </p>
      )}
      {active ? (
        <p role="status" className="text-sm text-[var(--muted-foreground)]">
          Wait for the current investigation or publication to finish before
          reviewing.
        </p>
      ) : (
        <fieldset disabled={busy} className="flex flex-col gap-3">
          <legend className="mb-2 text-xs font-medium">
            Cases covered by this review
          </legend>
          {(job.failures ?? []).map((f) => (
            <label key={f.itemId} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                className="accent-[var(--primary)]"
                checked={selected.includes(f.itemId)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, f.itemId]
                      : selected.filter((id) => id !== f.itemId),
                  )
                }
              />
              {f.refId} · {f.title}
            </label>
          ))}
          <Field>
            <FieldLabel htmlFor={`review-verdict-${job.id}`}>
              Verdict
            </FieldLabel>
            <select
              id={`review-verdict-${job.id}`}
              className={control}
              value={verdict}
              onChange={(e) =>
                setVerdict(e.target.value as RepairReviewVerdict)
              }
            >
              <option value="need_evidence">Need more evidence</option>
              <option value="request_changes">Request changes</option>
              <option value="product_defect">This is a product defect</option>
              <option value="accept" disabled={!job.patchDiff}>
                Accept proposed fix
              </option>
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor={`review-note-${job.id}`}>
              Review explanation
            </FieldLabel>
            <textarea
              id={`review-note-${job.id}`}
              className={control}
              rows={3}
              maxLength={12000}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`review-validation-${job.id}`}>
              QA validation
            </FieldLabel>
            <select
              id={`review-validation-${job.id}`}
              className={control}
              value={validation}
              onChange={(e) =>
                setValidation(e.target.value as typeof validation)
              }
            >
              <option value="not_run">Not run</option>
              <option value="passed">Passed — reported by QA</option>
              <option value="failed">Failed — reported by QA</option>
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor={`review-command-${job.id}`}>
              Validation command or note
            </FieldLabel>
            <textarea
              id={`review-command-${job.id}`}
              className={control}
              rows={2}
              maxLength={4000}
              value={validationNote}
              onChange={(e) => setValidationNote(e.target.value)}
            />
          </Field>
          <Button
            disabled={
              !explanation.trim() ||
              !selected.length ||
              (validation !== 'not_run' && !validationNote.trim())
            }
            onClick={() =>
              void submit(() =>
                automationRepairsApi.review(runId, job.id, {
                  attemptNumber: job.attemptCount,
                  patchDigest: job.proposalDigest!,
                  publicationCommit: job.publicationCommit ?? undefined,
                  verdict,
                  explanation,
                  itemIds: selected,
                  validation,
                  validationNote,
                }),
              )
            }
          >
            Save QA review
          </Button>
          {latest &&
            latest.attemptNumber === job.attemptCount &&
            ['request_changes', 'need_evidence'].includes(latest.verdict) && (
              <Button
                variant="outline"
                onClick={() =>
                  void submit(() =>
                    automationRepairsApi.revise(runId, job.id, latest.id),
                  )
                }
              >
                Revise fix using this feedback
              </Button>
            )}
          {
            <RepairDisclosure title="Clarify the expected behavior">
              <div className="flex flex-col gap-3">
              <p className="text-xs text-[var(--muted-foreground)]">Saving a clarification does not start work. Save a review requesting evidence or changes, then choose Revise fix to reassess it.</p>
                <Field>
                  <FieldLabel htmlFor={`clarify-expectation-${job.id}`}>
                    Expected behavior
                  </FieldLabel>
                  <textarea
                    id={`clarify-expectation-${job.id}`}
                    className={control}
                    rows={3}
                    maxLength={12000}
                    value={expected}
                    onChange={(e) => setExpected(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`clarify-basis-${job.id}`}>
                    Requirement or QA decision supporting it
                  </FieldLabel>
                  <textarea
                    id={`clarify-basis-${job.id}`}
                    className={control}
                    rows={2}
                    maxLength={4000}
                    value={basis}
                    onChange={(e) => setBasis(e.target.value)}
                  />
                </Field>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    className="accent-[var(--primary)]"
                    checked={reuse}
                    onChange={(e) => setReuse(e.target.checked)}
                  />
                  Save expectation for future repairs in this run and matching
                  context
                </label>
                <Button
                  disabled={
                    !expected.trim() || !basis.trim() || !selected.length
                  }
                  onClick={() =>
                    void submit(() =>
                      automationRepairsApi.clarify(runId, job.id, {
                        attemptNumber: job.attemptCount,
                        itemIds: selected,
                        expectedBehavior: expected,
                        basis,
                        saveForReuse: reuse,
                      }),
                    )
                  }
                >
                  Save clarification
                </Button>
              </div>
            </RepairDisclosure>
          }
          {job.triage?.action !== 'repair' &&
            job.triage?.cases?.some(supportsCaseRepair) && (
              <Button
                variant="outline"
                disabled={
                  !selected.length ||
                  selected.some(
                    (id) =>
                      !job.triage?.cases?.some(
                        (c) => c.itemId === id && supportsCaseRepair(c),
                      ),
                  )
                }
                onClick={() =>
                  void submit(() =>
                    automationRepairsApi.followUp(runId, job.id, selected),
                  )
                }
              >
                Investigate selected supported cases
              </Button>
            )}
        </fieldset>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]"
        >
          {error}
        </p>
      )}
      {!!job.decisionContext?.sources.some(
        (s) => s.kind === 'clarification',
      ) && (
        <RepairDisclosure title="Saved QA expectations">
          {job.decisionContext.sources
            .filter((s) => s.kind === 'clarification')
            .map((s) => (
              <article key={s.id} className="mb-3 text-xs">
                <p>
                  {s.title} · {new Date(s.recordedAt).toLocaleString()}
                </p>
                <p className="mt-1 whitespace-pre-wrap">{s.content}</p>
              </article>
            ))}
        </RepairDisclosure>
      )}
      {!!job.reviews?.length && (
        <RepairDisclosure title="QA review history" count={job.reviews.length}>
          {job.reviews.map((review) => (
            <article
              key={review.id}
              className="mb-3 border-b border-[var(--hairline)] pb-3 text-xs"
            >
              <p>
                Attempt {review.attemptNumber} ·{' '}
                {review.verdict.replaceAll('_', ' ')} · Reviewer {review.userId}{' '}
                · {new Date(review.createdAt).toLocaleString()}
              </p>
              <p className="mt-1 whitespace-pre-wrap">{review.explanation}</p>
              <p className="mt-1 text-[var(--muted-foreground)]">
                QA validation: {review.validation} {review.validationNote}
              </p>
              <p className="mt-1 break-all font-mono text-[var(--muted-foreground)]">
                Reviewed patch: {review.patchDigest.slice(0, 12)}{' '}
                {review.publicationCommit &&
                  `· head ${review.publicationCommit.slice(0, 12)}`}
              </p>
            </article>
          ))}
        </RepairDisclosure>
      )}
    </section>
  );
}
