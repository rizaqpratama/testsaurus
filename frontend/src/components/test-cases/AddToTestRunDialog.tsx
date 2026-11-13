'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { TestCase, TestRunAutomationConfiguration, TestRunCandidate } from '@/types';
import { TEST_RUN_STATUS_LABELS, normalizeExecutionLayout } from '@/types';
import { testRunsApi } from '@/lib/api/test-runs';
import { formatExecutionLayoutJobLabel, pickDefaultTargetJobId } from '@/lib/execution-layout-assignment';
import { useToastStore } from '@/store/toasts';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  testCase: Pick<TestCase, 'id' | 'folderId' | 'refId' | 'title'>;
  projectId: number;
  /** Called after a run took the case, so the caller can refresh its run history. */
  onAdded?: () => void;
}

const MODE_LABEL = { manual: 'Manual', automated: 'Automated' } as const;

export default function AddToTestRunDialog({ open, onOpenChange, testCase, projectId, onAdded }: Props) {
  const router = useRouter();
  const pushToast = useToastStore((state) => state.push);
  const [candidates, setCandidates] = useState<TestRunCandidate[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [configuration, setConfiguration] = useState<TestRunAutomationConfiguration | null>(null);
  const [jobId, setJobId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const selectedRun = candidates?.find((run) => run.id === selectedRunId) ?? null;
  const layout = useMemo(
    () => (configuration?.executionLayout ? normalizeExecutionLayout(configuration.executionLayout) : null),
    [configuration],
  );

  useEffect(() => {
    if (!open) return;
    setCandidates(null);
    setLoadError('');
    setSelectedRunId(null);
    setConfiguration(null);
    setSubmitError('');
    let cancelled = false;
    testRunsApi.listCandidatesForTestCase(testCase.id)
      .then((res) => { if (!cancelled) setCandidates(res.data); })
      .catch((e: { message?: string }) => {
        if (cancelled) return;
        setCandidates([]);
        setLoadError(e.message || 'Failed to load test runs');
      });
    return () => { cancelled = true; };
  }, [open, testCase.id]);

  // An automated run needs a target job, so load its settings once it is picked.
  useEffect(() => {
    setConfiguration(null);
    setJobId('');
    setSubmitError('');
    if (!selectedRun || selectedRun.executionMode !== 'automated') return;
    let cancelled = false;
    testRunsApi.getAutomationConfiguration(selectedRun.id)
      .then((res) => {
        if (cancelled) return;
        setConfiguration(res.data);
        const next = res.data.executionLayout
          ? pickDefaultTargetJobId(res.data.executionLayout, res.data.testCaseFolderIds ?? {}, [testCase.folderId])
          : null;
        setJobId(next ?? '');
      })
      .catch((e: { message?: string }) => {
        if (!cancelled) setSubmitError(e.message || 'Failed to load the run settings');
      });
    return () => { cancelled = true; };
  }, [selectedRun, testCase.folderId]);

  const needsJob = selectedRun?.executionMode === 'automated';
  const canSubmit = selectedRun != null && !submitting && (!needsJob || (layout != null && jobId !== ''));

  const submit = async () => {
    if (!selectedRun) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      if (selectedRun.executionMode === 'automated') {
        await testRunsApi.addAutomationAssignments(selectedRun.id, { jobId, refs: [{ testCaseId: testCase.id }] });
      } else {
        await testRunsApi.addItems(selectedRun.id, [testCase.id]);
      }
      pushToast({
        message: `Added to ${selectedRun.name}.`,
        actionLabel: 'View run',
        onAction: () => router.push(`/projects/${projectId}/test-runs/${selectedRun.id}`),
      });
      onAdded?.();
      onOpenChange(false);
    } catch (e) {
      setSubmitError((e as { message?: string }).message || 'Failed to add the test case to the run');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="add-to-test-run-dialog">
        <DialogHeader>
          <DialogTitle>Add to test run</DialogTitle>
          <DialogDescription>
            {testCase.refId ? `${testCase.refId} · ` : ''}{testCase.title}
          </DialogDescription>
        </DialogHeader>

        {candidates === null ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : candidates.length === 0 ? (
          <p className="py-4 text-sm text-[var(--muted-foreground)]" data-testid="add-to-test-run-empty">
            {loadError || 'No active runs in this suite can take this case.'}
          </p>
        ) : (
          <fieldset className="flex max-h-72 flex-col gap-1 overflow-y-auto" data-testid="add-to-test-run-list">
            <legend className="sr-only">Test runs</legend>
            {candidates.map((run) => (
              <label
                key={run.id}
                className="flex cursor-pointer items-center gap-3 rounded-[var(--rounded-md)] border border-[var(--hairline)] px-3 py-2 text-sm hover:bg-[var(--canvas-soft)]"
              >
                <input
                  type="radio"
                  name="add-to-test-run"
                  checked={selectedRunId === run.id}
                  onChange={() => setSelectedRunId(run.id)}
                  data-testid={`add-to-test-run-option-${run.id}`}
                />
                <span className="min-w-0 flex-1 truncate text-[var(--ink)]">{run.name}</span>
                <span className="shrink-0 rounded-full bg-[var(--surface-400)] px-2 py-0.5 text-xs text-[var(--muted-foreground)]">
                  {MODE_LABEL[run.executionMode]}
                </span>
                <span className="shrink-0 text-xs text-[var(--muted-foreground)]">
                  {TEST_RUN_STATUS_LABELS[run.status as keyof typeof TEST_RUN_STATUS_LABELS] ?? run.status}
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {needsJob && (
          <div className="flex flex-col gap-1">
            <label htmlFor="add-to-test-run-job" className="text-xs font-semibold text-[var(--ink)]">Target job</label>
            <select
              id="add-to-test-run-job"
              data-testid="add-to-test-run-job"
              value={jobId}
              onChange={(e) => setJobId(e.target.value)}
              disabled={!layout}
              required
              className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-2 py-1.5 text-sm text-[var(--ink)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)]"
            >
              {layout?.jobs.map((job, index) => (
                <option key={job.id ?? index} value={job.id ?? ''}>{formatExecutionLayoutJobLabel(job, index)}</option>
              ))}
            </select>
            <p className="text-xs text-[var(--muted-foreground)]">
              Added cases run in the next build. Builds already in progress are not changed.
            </p>
          </div>
        )}

        {submitError && (
          <p className="rounded-md bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]" role="alert">
            {submitError}
          </p>
        )}

        <DialogFooter className="border-t border-[var(--hairline)] bg-[var(--canvas-soft)]">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting} data-testid="add-to-test-run-cancel">
            Cancel
          </Button>
          <Button variant="cta" onClick={submit} disabled={!canSubmit} data-testid="add-to-test-run-confirm">
            {submitting ? 'Adding…' : 'Add to run'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
