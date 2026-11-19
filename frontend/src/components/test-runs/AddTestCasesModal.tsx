'use client';

import { useEffect, useState, useMemo } from 'react';
import type { Folder, TestCase, TestRun, TestRunAutomationConfiguration, TestSuite } from '@/types';
import { normalizeExecutionLayout } from '@/types';
import { formatExecutionLayoutJobLabel, pickDefaultTargetJobId } from '@/lib/execution-layout-assignment';
import { foldersApi } from '@/lib/api/folders';
import { testSuitesApi } from '@/lib/api/test-suites';
import Spinner from '@/components/ui/Spinner';
import Button from '@/components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/Dialog';
import TestCaseSelectionExplorer from '@/components/test-cases/TestCaseSelectionExplorer';

interface AddTestCasesModalProps {
  open: boolean;
  onClose: () => void;
  run: TestRun;
  /** `jobId` is set only for automated runs, where the user picks the job the cases join. */
  onAdd: (ids: number[], jobId?: string) => Promise<void>;
  /** Present for automated runs: membership and jobs come from the saved settings, not the current build. */
  automation?: { configuration: TestRunAutomationConfiguration };
}

function flattenFolders(nodes: Folder[]): Folder[] {
  const flat: Folder[] = [];
  const walk = (list: Folder[]) => {
    list.forEach((n) => {
      flat.push(n);
      if (n.children?.length) walk(n.children);
    });
  };
  walk(nodes);
  return flat;
}

export default function AddTestCasesModal({ open, onClose, run, onAdd, automation }: AddTestCasesModalProps) {
  const isSuiteLocked = Boolean(run.testSuiteId);

  const [suites, setSuites] = useState<TestSuite[]>([]);
  const [selectedSuiteId, setSelectedSuiteId] = useState<number | 'all'>('all');
  const [folders, setFolders] = useState<Folder[]>([]);
  const [folderCounts, setFolderCounts] = useState<Record<number, number>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(false);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [loadedCases, setLoadedCases] = useState<TestCase[]>([]);
  const [targetJobId, setTargetJobId] = useState<string>('');
  const [jobPickedManually, setJobPickedManually] = useState(false);

  const configuration = automation?.configuration ?? null;
  const layout = useMemo(
    () => (configuration?.executionLayout ? normalizeExecutionLayout(configuration.executionLayout) : null),
    [configuration],
  );

  const existingTestCaseIds = useMemo(
    () => configuration
      ? configuration.testCaseIds
      : run.items.map((i) => i.testCaseId).filter((id): id is number => id != null),
    [configuration, run.items],
  );

  // Default to the job already holding the most cases from the folders being
  // added, until the user picks one themselves.
  useEffect(() => {
    if (!layout || jobPickedManually) return;
    const selectedFolderIds = loadedCases.filter((c) => selected.includes(c.id)).map((c) => c.folderId);
    setTargetJobId(pickDefaultTargetJobId(layout, configuration?.testCaseFolderIds ?? {}, selectedFolderIds) ?? '');
  }, [configuration, jobPickedManually, layout, loadedCases, selected]);

  // ── Phase 1: on open — fetch suite options only ───────────────────────────
  useEffect(() => {
    if (!open) return;

    setSelected([]);
    setLoadedCases([]);
    setJobPickedManually(false);
    setSelectedSuiteId(isSuiteLocked ? run.testSuiteId! : 'all');
    setLoadingInitial(true);

    const suitesFetch = isSuiteLocked
      ? Promise.resolve<TestSuite[]>([])
      : testSuitesApi.list(run.projectId).then((r) => r.data);

    suitesFetch
      .then((suitesData) => {
        setSuites(suitesData);
      })
      .catch(() => {
        setSuites([]);
      })
      .finally(() => setLoadingInitial(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // ── Phase 2: on suite change — re-fetch folder tree ───────────────────────
  useEffect(() => {
    if (!open || loadingInitial) return;

    setLoadingFolders(true);
    setSelected([]);

    const suiteId =
      selectedSuiteId === 'all'
        ? undefined
        : (selectedSuiteId as number);

    Promise.all([
      foldersApi.getTree(run.projectId, suiteId),
      foldersApi.getTestCaseCounts(run.projectId),
    ])
      .then(([treeResponse, countResponse]) => {
        setFolders(flattenFolders(treeResponse.data));
        setFolderCounts(countResponse.data);
      })
      .catch(() => {
        setFolders([]);
        setFolderCounts({});
      })
      .finally(() => setLoadingFolders(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedSuiteId, loadingInitial]);

  const handleConfirm = async () => {
    if (selected.length === 0) return;
    setSubmitting(true);
    try {
      if (layout) await onAdd(selected, targetJobId);
      else await onAdd(selected);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const isLoading = loadingInitial || loadingFolders;

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add test cases to run</DialogTitle>
        </DialogHeader>

        {/* ── Suite selector (only for runs not locked to a suite) ── */}
        {!isSuiteLocked && !loadingInitial && suites.length > 0 && (
          <div className="flex items-center gap-2">
            <label className="shrink-0 text-xs text-[var(--muted)]">Suite</label>
            <select
              value={selectedSuiteId}
              onChange={(e) => {
                const v = e.target.value;
                setSelectedSuiteId(v === 'all' ? 'all' : Number(v));
              }}
              className="flex-1 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-2 py-1.5 text-sm text-[var(--ink)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)]"
            >
              <option value="all">All suites</option>
              {suites.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
        )}

        {layout && (
          <div className="flex items-center gap-2" data-testid="add-test-cases-job-row">
            <label htmlFor="add-test-cases-job" className="shrink-0 text-xs text-[var(--muted)]">Target job</label>
            <select
              id="add-test-cases-job"
              data-testid="add-test-cases-job"
              value={targetJobId}
              onChange={(e) => {
                setTargetJobId(e.target.value);
                setJobPickedManually(true);
              }}
              required
              className="flex-1 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-2 py-1.5 text-sm text-[var(--ink)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)]"
            >
              {layout.jobs.map((job, index) => (
                <option key={job.id ?? index} value={job.id ?? ''}>{formatExecutionLayoutJobLabel(job, index)}</option>
              ))}
            </select>
          </div>
        )}

        {/* ── Selector body ── */}
        {loadingInitial ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : (
          <div className="relative">
            {loadingFolders && (
              <div className="absolute inset-0 z-10 flex items-center justify-center rounded-[var(--rounded-lg)] bg-[var(--surface-card)]/70">
                <Spinner />
              </div>
            )}
            <TestCaseSelectionExplorer
              projectId={run.projectId}
              folders={folders}
              counts={folderCounts}
              selected={selected}
              excludedIds={existingTestCaseIds}
              onChange={setSelected}
              onLoadedCasesChange={setLoadedCases}
            />
          </div>
        )}

        {layout && (
          <p className="text-xs text-[var(--muted-foreground)]" data-testid="add-test-cases-next-build-note">
            Added cases run in the next build. Builds already in progress are not changed.
          </p>
        )}

        <DialogFooter
          className="border-t border-[var(--hairline)] bg-[var(--canvas-soft)]"
          data-testid="add-test-cases-footer"
        >
          <Button
            variant="outline"
            className="bg-[var(--surface-card)]"
            onClick={onClose}
            disabled={submitting}
            data-testid="add-test-cases-cancel"
          >
            Cancel
          </Button>
          <Button
            variant="cta"
            onClick={handleConfirm}
            disabled={selected.length === 0 || submitting || isLoading || (layout != null && !targetJobId)}
            data-testid="add-test-cases-confirm"
          >
            {submitting ? (
              <span className="flex items-center gap-2">
                <Spinner className="w-4 h-4" /> Adding…
              </span>
            ) : (
              `Add selected (${selected.length})`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
