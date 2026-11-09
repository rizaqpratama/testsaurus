'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  TEST_CASE_TRASH_RETENTION_DAYS,
  isDeleteConfirmed,
  type TestCaseDeleteImpact,
} from '@testsaurus/shared';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import Spinner from '@/components/ui/Spinner';
import { testCasesApi } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import { ApiError } from '@/lib/api/client';
import { useToastStore } from '@/store/toasts';

export type DeleteTarget =
  /** Cases and/or whole folders (subtrees included), e.g. a tree selection. */
  | { kind: 'cases'; ids: number[]; folderIds?: number[] }
  | { kind: 'folder'; folderId: number; folderName: string };

interface DeleteTestCasesDialogProps {
  projectId: number;
  /** Null keeps the dialog closed. */
  target: DeleteTarget | null;
  onClose: () => void;
  /** Called after the cases are in Trash (and the folder is gone, for folder targets). */
  onDeleted: (result: { count: number }) => void;
}

/**
 * Deleting moves cases to Trash. A plain confirm is enough unless a selected
 * case is used by a test run (any status) or is an embedded scenario other
 * cases call — then the user types the refId (one case) or the number of
 * affected cases (several). The server re-checks, so a stale dialog fails closed.
 */
export default function DeleteTestCasesDialog({ projectId, target, onClose, onDeleted }: DeleteTestCasesDialogProps) {
  const [impact, setImpact] = useState<TestCaseDeleteImpact | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const push = useToastStore((state) => state.push);

  const loadImpact = useCallback(async () => {
    if (!target) return;
    setLoading(true);
    try {
      const res = target.kind === 'folder'
        ? await foldersApi.getDeleteImpact(projectId, target.folderId)
        : await testCasesApi.getDeleteImpact(projectId, target.ids, target.folderIds);
      setImpact(res.data);
      setError(null);
    } catch (e) {
      setImpact(null);
      setError(e instanceof Error ? e.message : 'Could not check which test runs use these cases.');
    } finally {
      setLoading(false);
    }
  }, [projectId, target]);

  useEffect(() => {
    setTyped('');
    setError(null);
    setImpact(null);
    if (target) void loadImpact();
  }, [target, loadImpact]);

  if (!target) return null;

  const required = impact?.confirmationRequired ?? null;
  const canSubmit = !!impact && !loading && !submitting && isDeleteConfirmed(required, typed);
  const caseCount = impact?.selectedCount ?? 0;

  const submit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      let count = caseCount;
      if (target.kind === 'folder') {
        await foldersApi.delete(projectId, target.folderId, required ? typed.trim() : undefined);
        push({
          message: caseCount
            ? `Folder deleted. ${caseCount} test case${caseCount === 1 ? '' : 's'} moved to Trash.`
            : 'Folder deleted.',
          durationMs: 10_000,
        });
      } else {
        const res = await testCasesApi.trash(projectId, target.ids, required ? typed.trim() : undefined, target.folderIds);
        count = res.data.count;
        const batchId = res.data.trashBatchId;
        push({
          message: `${count} test case${count === 1 ? '' : 's'} moved to Trash.`,
          actionLabel: 'Undo',
          onAction: async () => {
            const restored = await testCasesApi.restore(projectId, { batchId });
            const removed = restored.data.pendingScope.length;
            // Undo brings the cases back but never re-adds them to upcoming builds.
            if (removed) {
              push({
                message: `Restored. ${removed} upcoming-build assignment${removed === 1 ? ' was' : 's were'} removed when you deleted — review ${removed === 1 ? 'it' : 'them'} in the test run settings.`,
                durationMs: 15_000,
              });
            }
          },
        });
      }
      onDeleted({ count });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // A run started using these cases after the dialog opened: show the new impact.
        setTyped('');
        await loadImpact();
        setError('These test cases are now used by a test run. Review the list below and confirm again.');
      } else {
        setError(e instanceof Error ? e.message : 'Delete failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const folderCount = target.kind === 'cases' ? target.folderIds?.length ?? 0 : 0;
  const title = target.kind === 'folder'
    ? `Delete folder "${target.folderName}"?`
    : folderCount
      ? `Delete ${target.ids.length + folderCount} selected items?`
      : `Delete ${target.ids.length === 1 ? 'test case' : `${target.ids.length} test cases`}?`;

  const expectedLabel = impact?.confirmationKind === 'ref-id'
    ? `Type ${required} to confirm`
    : `Type ${required} to confirm the number of test cases used by test runs`;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !submitting) onClose(); }}>
      <DialogContent className="sm:max-w-lg" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        {loading && !impact && (
          <div className="flex justify-center py-4"><Spinner /></div>
        )}

        {impact && (
          <div className="flex flex-col gap-3 text-[var(--body-sm)] text-[var(--body)]">
            <p>
              {target.kind === 'folder' || folderCount
                ? `Folders and their subfolders are deleted. ${caseCount} test case${caseCount === 1 ? '' : 's'} move to Trash.`
                : 'Moved to Trash.'}{' '}
              You can restore {caseCount === 1 ? 'it' : 'them'} from{' '}
              <Link href={`/projects/${projectId}/trash`} className="underline">Trash</Link>{' '}
              for {TEST_CASE_TRASH_RETENTION_DAYS} days.
            </p>

            {impact.referenced.length > 0 && (
              <>
                <div
                  role="alert"
                  data-testid="delete-impact-warning"
                  className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-[var(--destructive)]"
                >
                  {impact.referenced.length === 1 && caseCount === 1
                    ? 'This test case is used by test runs.'
                    : `${impact.referenced.length} of these test cases are used by test runs.`}{' '}
                  Past builds keep their results. Future builds and job assignments will no longer include
                  {impact.referenced.length === 1 ? ' it' : ' them'}.
                </div>
                <ul className="flex max-h-48 flex-col gap-2 overflow-y-auto" data-testid="delete-impact-list">
                  {impact.referenced.map((item) => (
                    <li key={item.id} className="rounded-[var(--rounded-sm)] border border-[var(--border)] px-3 py-2">
                      <div className="font-medium text-[var(--ink)]">{item.refId} · {item.title}</div>
                      {item.runs.length > 0 && (
                        <div className="text-[var(--muted-foreground)]">
                          {item.runs.slice(0, 5).map((run) => (
                            <span key={run.id} className="mr-2">
                              {run.name}{run.inFutureScope ? ' (next build)' : ''}
                            </span>
                          ))}
                          {item.runs.length > 5 && `+${item.runs.length - 5} more`}
                        </div>
                      )}
                      {item.usedByCases.length > 0 && (
                        <div className="text-[var(--muted-foreground)]">
                          Called by {item.usedByCases.slice(0, 5).map((c) => c.refId).join(', ')}
                          {item.usedByCases.length > 5 && ` +${item.usedByCases.length - 5} more`}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                {impact.referenced.some((item) => item.usedByCases.length > 0) && (
                  <p className="text-[var(--muted-foreground)]">
                    Test runs that use the cases calling an embedded scenario will not show its steps if it is
                    permanently deleted. While it is in Trash they keep showing.
                  </p>
                )}
                <label className="flex flex-col gap-1.5">
                  <span className="font-medium text-[var(--ink)]">{expectedLabel}</span>
                  <Input
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    placeholder={required ?? ''}
                    autoComplete="off"
                    data-testid="delete-confirm-input"
                  />
                </label>
              </>
            )}
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--destructive)]">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={submitting} data-testid="confirm-dialog-cancel">
            Cancel
          </Button>
          <Button variant="destructive" size="sm" onClick={submit} disabled={!canSubmit} data-testid="confirm-dialog-confirm">
            {submitting ? 'Deleting...' : 'Delete'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
