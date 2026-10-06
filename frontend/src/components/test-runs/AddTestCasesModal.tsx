'use client';

import { useEffect, useState, useMemo } from 'react';
import type { Folder, TestCase, TestRun, TestSuite } from '@/types';
import { foldersApi } from '@/lib/api/folders';
import { listAllByProject } from '@/lib/api/test-cases';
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
  onAdd: (ids: number[]) => Promise<void>;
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

export default function AddTestCasesModal({ open, onClose, run, onAdd }: AddTestCasesModalProps) {
  const isSuiteLocked = Boolean(run.testSuiteId);

  const [suites, setSuites] = useState<TestSuite[]>([]);
  const [selectedSuiteId, setSelectedSuiteId] = useState<number | 'all'>('all');
  const [allTestCases, setAllTestCases] = useState<TestCase[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(false);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [testCaseLoadStatus, setTestCaseLoadStatus] = useState({
    loaded: 0,
    total: 0,
    complete: true,
  });

  const existingTestCaseIds = useMemo(
    () => run.items.map((i) => i.testCaseId),
    [run.items],
  );

  // ── Phase 1: on open — fetch suites (if needed) + all test cases ──────────
  useEffect(() => {
    if (!open) return;

    setSelected([]);
    setSelectedSuiteId(isSuiteLocked ? run.testSuiteId! : 'all');
    setLoadingInitial(true);

    const suitesFetch = isSuiteLocked
      ? Promise.resolve<TestSuite[]>([])
      : testSuitesApi.list(run.projectId).then((r) => r.data);

    Promise.all([
      suitesFetch,
      listAllByProject(run.projectId, { isEmbedded: false }),
    ])
      .then(([suitesData, tcRes]) => {
        setSuites(suitesData);
        setAllTestCases(tcRes.data);
        setTestCaseLoadStatus({
          loaded: tcRes.data.length,
          total: tcRes.total,
          complete: tcRes.complete,
        });
      })
      .catch(() => {
        setSuites([]);
        setAllTestCases([]);
        setTestCaseLoadStatus({ loaded: 0, total: 0, complete: false });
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

    foldersApi
      .getTree(run.projectId, suiteId)
      .then((r) => setFolders(flattenFolders(r.data)))
      .catch(() => setFolders([]))
      .finally(() => setLoadingFolders(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedSuiteId, loadingInitial]);

  // ── Client-side: filter test cases to those in the fetched folder set ──────
  const visibleTestCases = useMemo(() => {
    if (selectedSuiteId === 'all') return allTestCases;
    const folderIds = new Set(folders.map((f) => f.id));
    return allTestCases.filter(
      (tc) => tc.folderId != null && folderIds.has(tc.folderId),
    );
  }, [allTestCases, folders, selectedSuiteId]);

  const handleConfirm = async () => {
    if (selected.length === 0) return;
    setSubmitting(true);
    try {
      await onAdd(selected);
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
              testCases={visibleTestCases}
              selected={selected}
              excludedIds={existingTestCaseIds}
              onChange={setSelected}
              loadStatus={{
                loading: loadingInitial,
                ...testCaseLoadStatus,
              }}
            />
          </div>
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
            disabled={selected.length === 0 || submitting || isLoading}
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
