'use client';

import { useEffect, useState } from 'react';
import type { TestCaseTrashRemoval } from '@testsaurus/shared';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import { testCasesApi } from '@/lib/api/test-cases';

const KIND_LABEL: Record<TestCaseTrashRemoval['kind'], string> = {
  configured: 'Next build scope',
  outline_selection: 'Scenario Outline rows',
  layout_assignment: 'Job assignment',
};

interface RestoreScopeDialogProps {
  projectId: number;
  /** Removals made when the restored cases were deleted; empty keeps the dialog closed. */
  removals: TestCaseTrashRemoval[];
  caseLabels: Record<number, string>;
  onClose: () => void;
}

/**
 * Restoring a case never puts it back into future test runs on its own. This is
 * the explicit review step: pick what to re-add, or skip everything.
 */
export default function RestoreScopeDialog({ projectId, removals, caseLabels, onClose }: RestoreScopeDialogProps) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Re-adds that no longer fit; shown instead of closing so they are not missed.
  const [skippedNotes, setSkippedNotes] = useState<string[]>([]);

  useEffect(() => {
    setSelected(new Set(removals.map((removal) => removal.id)));
    setError(null);
    setSkippedNotes([]);
  }, [removals]);

  if (!removals.length) return null;

  const toggle = (id: number) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const resolve = async (apply: boolean) => {
    setSaving(true);
    try {
      // Anything unchecked is dismissed so the question is not asked again.
      const chosen = removals.filter((removal) => selected.has(removal.id)).map((removal) => removal.id);
      const rest = removals.filter((removal) => !selected.has(removal.id)).map((removal) => removal.id);
      let notes: string[] = [];
      if (apply && chosen.length) {
        const res = await testCasesApi.resolveScope(projectId, chosen, true);
        notes = res.data.skipped.map((entry) => {
          const removal = removals.find((candidate) => candidate.id === entry.id);
          const label = removal ? caseLabels[removal.testCaseId] ?? `#${removal.testCaseId}` : 'Test case';
          return `${label} — ${entry.reason}`;
        });
      }
      const dismissed = apply ? rest : removals.map((removal) => removal.id);
      if (dismissed.length) await testCasesApi.resolveScope(projectId, dismissed, false);
      if (notes.length) setSkippedNotes(notes); else onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the test runs.');
    } finally {
      setSaving(false);
    }
  };

  if (skippedNotes.length) {
    return (
      <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
        <DialogContent className="sm:max-w-lg" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Some test cases could not be added back</DialogTitle>
          </DialogHeader>
          <ul className="flex flex-col gap-2 text-[var(--body-sm)] text-[var(--body)]" data-testid="restore-scope-skipped">
            {skippedNotes.map((note) => <li key={note}>{note}</li>)}
          </ul>
          <div className="flex justify-end pt-1">
            <Button variant="cta" size="sm" onClick={onClose} data-testid="restore-scope-done">Close</Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="sm:max-w-lg" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Add restored test cases back to test runs?</DialogTitle>
        </DialogHeader>
        <p className="text-[var(--body-sm)] text-[var(--body)]">
          These cases were removed from upcoming builds when they were deleted. Nothing is re-added unless you choose it.
        </p>
        <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto" data-testid="restore-scope-list">
          {removals.map((removal) => (
            <li key={removal.id}>
              <label className="flex cursor-pointer items-start gap-2 rounded-[var(--rounded-sm)] border border-[var(--border)] px-3 py-2 text-[var(--body-sm)]">
                <input
                  type="checkbox"
                  checked={selected.has(removal.id)}
                  onChange={() => toggle(removal.id)}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium text-[var(--ink)]">{caseLabels[removal.testCaseId] ?? `#${removal.testCaseId}`}</span>
                  <span className="block text-[var(--muted-foreground)]">
                    {KIND_LABEL[removal.kind]} · {removal.testRunName ?? 'Test run'}
                    {removal.jobName ? ` · job ${removal.jobName}` : ''}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        {error && (
          <div role="alert" className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--destructive)]">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" size="sm" onClick={() => resolve(false)} disabled={saving} data-testid="restore-scope-skip">
            Don&apos;t add back
          </Button>
          <Button variant="cta" size="sm" onClick={() => resolve(true)} disabled={saving || selected.size === 0} data-testid="restore-scope-apply">
            {saving ? 'Saving...' : `Add ${selected.size} back`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
