'use client';

import { useCallback, useRef, useState } from 'react';
import { testCasesApi } from '@/lib/api/test-cases';
import { nextCopyTitle } from '@/lib/copy-title';
import FolderPicker from '@/components/folders/FolderPicker';

/** Matches the per-folder fetch limit used elsewhere for a folder's contents. */
const DESTINATION_LOAD_LIMIT = 1000;

export interface BulkDuplicateResult {
  created: number;
  targetFolderId: number;
  /** False when the batch stopped early; the caller keeps the dialog open. */
  complete: boolean;
}

interface Props {
  /** The test cases to copy. Folders in a selection are ignored by design. */
  selectedIds: Set<number>;
  projectId: number;
  /** Suite for a destination folder created at the root from inside the picker. */
  testSuiteId?: number;
  onFinished: (result: BulkDuplicateResult) => void;
  onCancel: () => void;
}

/**
 * Copies a selection into one folder, flat, with auto-numbered titles.
 *
 * Names are resolved against the destination's existing titles fetched once,
 * rather than per-candidate title-conflict probes like the single-case dialog:
 * that path costs up to 20 requests *per case*, which a batch cannot pay. The
 * trade is that bulk uniqueness is folder-scoped where the single-case dialog
 * is project-scoped — the destination is what the user is actually looking at.
 */
export default function BulkDuplicateModal({
  selectedIds,
  projectId,
  testSuiteId,
  onFinished,
  onCancel,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState('');
  // Survives a retry after a partial failure, so the copies that already landed
  // are not made a second time under fresh numbers.
  const copiedIdsRef = useRef<Set<number>>(new Set());

  const total = selectedIds.size;

  const handleConfirm = useCallback(
    async (targetFolderId: number) => {
      setSaving(true);
      setError('');

      const copied = copiedIdsRef.current;
      setDone(copied.size);

      try {
        const existing = await testCasesApi.listByFolder(targetFolderId, {
          limit: DESTINATION_LOAD_LIMIT,
        });
        const taken = new Set((existing.data ?? []).map((tc) => tc.title));

        for (const id of selectedIds) {
          if (copied.has(id)) continue;
          const source = await testCasesApi.get(id);
          const title = nextCopyTitle(source.data.title, taken);
          // Claim the name before the request so two copies of the same source
          // in one batch don't both land on "(1)".
          taken.add(title);
          await testCasesApi.duplicate(id, { title, folderId: targetFolderId });
          copied.add(id);
          setDone(copied.size);
        }
      } catch (err: any) {
        // Copies already made are real — say so rather than implying nothing
        // happened, and let the caller refresh around a still-open dialog.
        setError(
          copied.size > 0
            ? `${err?.message || 'Duplication failed'} — ${copied.size} of ${total} copied so far. Retrying skips those.`
            : err?.message || 'Duplication failed.',
        );
        setSaving(false);
        onFinished({ created: copied.size, targetFolderId, complete: false });
        return;
      }

      setSaving(false);
      onFinished({ created: copied.size, targetFolderId, complete: true });
    },
    [selectedIds, total, onFinished],
  );

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-[var(--muted-foreground)]">
        {total} test case{total !== 1 ? 's' : ''} will be copied into the folder you pick, each named
        after its original with a number appended — <span className="text-[var(--foreground)]">Login flow (1)</span>.
        Steps, description, tags and metadata come along.
      </p>

      <FolderPicker
        projectId={projectId}
        saving={saving}
        onConfirm={handleConfirm}
        onCancel={onCancel}
        confirmLabel={`Duplicate ${total}`}
        busyLabel={`Duplicating ${done}/${total}…`}
        allowCreate
        testSuiteId={testSuiteId}
      />

      {error && <p className="text-sm text-[var(--destructive)]">{error}</p>}
    </div>
  );
}
