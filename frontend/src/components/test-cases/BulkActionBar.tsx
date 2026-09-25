'use client';

import { useState, useCallback } from 'react';
import { Circle, AlertTriangle, Bot, Wrench, Timer, Ban, HelpCircle, Copy } from 'lucide-react';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import { testCasesApi } from '@/lib/api/test-cases';
import { PRIORITY_OPTIONS } from '@/lib/priority-options';
import FolderPicker from '@/components/folders/FolderPicker';
import BulkDuplicateModal from '@/components/test-cases/BulkDuplicateModal';
import { useAppStore } from '@/store';

const STATUS_OPTIONS = [
  { value: 'draft', label: 'Draft', icon: Circle },
  { value: 'active', label: 'Active', icon: Circle },
  { value: 'deprecated', label: 'Deprecated', icon: Circle },
] as const;

const STATUS_COLORS: Record<string, string> = {
  draft: '#c08532',
  active: '#1f8a65',
  deprecated: '#cf2d56',
};

const BULK_COVERAGE_OPTIONS = [
  { value: 'manual', label: 'Manual', icon: Circle },
  { value: 'auto', label: 'Auto', icon: Bot },
  { value: 'modified', label: 'Modified', icon: Wrench },
  { value: 'stale', label: 'Stale', icon: Timer },
  { value: 'skipped', label: 'Skipped', icon: Ban },
  { value: 'other', label: 'Other', icon: HelpCircle },
] as const;

interface BulkActionBarProps {
  selectedIds: Set<number>;
  onClear: () => void;
  onSelectAll?: () => void;
  onRefresh: () => void;
  projectId: number;
  excludeFolderId?: number;
  /**
   * Folders in the selection alongside the test cases. Reported separately —
   * a folder-only selection is real work and must not read as "0 selected".
   */
  folderCount?: number;
  /**
   * Supplied by callers whose selection can include folders. Folder moves and
   * deletes cascade server-side and must be reduced to branch roots first, so
   * those callers own the operation; without these the bar acts on test cases
   * alone, which is all `FolderDetail` ever selects.
   */
  onBulkMove?: (targetFolderId: number) => Promise<void>;
  onBulkDelete?: () => Promise<void>;
  /**
   * Fired once a duplication finishes in full, with the folder the copies
   * landed in. Only callers showing a single folder need this — a screen that
   * already renders the whole tree has the copies on screen either way.
   */
  onDuplicated?: (targetFolderId: number) => void;
}

export default function BulkActionBar({
  selectedIds,
  onClear,
  onSelectAll,
  onRefresh,
  projectId,
  excludeFolderId,
  folderCount = 0,
  onBulkMove,
  onBulkDelete,
  onDuplicated,
}: BulkActionBarProps) {
  const [movePickerOpen, setMovePickerOpen] = useState(false);
  const [movingSaving, setMovingSaving] = useState(false);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [coveragePickerOpen, setCoveragePickerOpen] = useState(false);
  const [coverageSaving, setCoverageSaving] = useState(false);
  const [coverageValue, setCoverageValue] = useState('manual');
  const [priorityPickerOpen, setPriorityPickerOpen] = useState(false);
  const [priorityValue, setPriorityValue] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [prioritySaving, setPrioritySaving] = useState(false);
  const [statusPickerOpen, setStatusPickerOpen] = useState(false);
  const [statusValue, setStatusValue] = useState('draft');
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusUpdateSuccess, setStatusUpdateSuccess] = useState(false);

  // Only needed so a destination folder created at the root lands in the suite
  // the user is browsing; subfolders inherit theirs from the parent.
  const selectedTestSuiteId = useAppStore((s) => s.selectedTestSuiteIds[projectId]);
  const refreshFolders = useAppStore((s) => s.refreshFolders);

  const selectedCoverageOption = BULK_COVERAGE_OPTIONS.find((o) => o.value === coverageValue) ?? BULK_COVERAGE_OPTIONS[0];
  const selectedPriorityOption = PRIORITY_OPTIONS.find((o) => o.value === priorityValue) ?? PRIORITY_OPTIONS[1];

  const handleBulkDelete = useCallback(async () => {
    setBulkDeleting(true);
    try {
      if (onBulkDelete) {
        await onBulkDelete();
      } else {
        for (const id of selectedIds) {
          await testCasesApi.delete(id);
        }
        onClear();
        onRefresh();
      }
      setBulkDeleteConfirmOpen(false);
    } finally {
      setBulkDeleting(false);
    }
  }, [selectedIds, onClear, onRefresh, onBulkDelete]);

  const handleBulkCoverageUpdate = useCallback(async () => {
    if (selectedIds.size === 0) return;
    setCoverageSaving(true);
    try {
      for (const id of selectedIds) {
        await testCasesApi.update(id, { automationTestCoverage: coverageValue });
      }
      setCoveragePickerOpen(false);
      onClear();
      onRefresh();
    } finally {
      setCoverageSaving(false);
    }
  }, [coverageValue, selectedIds, onClear, onRefresh]);

  const handleBulkPriorityUpdate = useCallback(async () => {
    if (selectedIds.size === 0) return;
    setPrioritySaving(true);
    try {
      for (const id of selectedIds) {
        await testCasesApi.update(id, { priority: priorityValue });
      }
      setPriorityPickerOpen(false);
      onClear();
      onRefresh();
    } catch (err) {
      console.error('Bulk priority update failed:', err);
      setPriorityPickerOpen(false);
    } finally {
      setPrioritySaving(false);
    }
  }, [priorityValue, selectedIds, onClear, onRefresh]);

  const handleBulkStatusUpdate = useCallback(async () => {
    if (selectedIds.size === 0) return;
    setStatusSaving(true);
    try {
      for (const id of selectedIds) {
        await testCasesApi.update(id, { status: statusValue as 'draft' | 'active' | 'deprecated' });
      }
      setStatusPickerOpen(false);
      onClear();
      setStatusUpdateSuccess(true);
      setTimeout(() => setStatusUpdateSuccess(false), 2000);
      onRefresh();
    } catch (err) {
      console.error('Bulk status update failed:', err);
    } finally {
      setStatusSaving(false);
    }
  }, [statusValue, selectedIds, onClear, onRefresh]);

  const handleMultiMove = useCallback(async (targetFolderId: number) => {
    setMovingSaving(true);
    try {
      if (onBulkMove) {
        await onBulkMove(targetFolderId);
      } else {
        for (const id of selectedIds) {
          await testCasesApi.update(id, { folderId: targetFolderId });
        }
        onClear();
        onRefresh();
      }
      setMovePickerOpen(false);
    } finally {
      setMovingSaving(false);
    }
  }, [selectedIds, onClear, onRefresh, onBulkMove]);

  // Folders alone are still a selection worth acting on.
  if (selectedIds.size === 0 && folderCount === 0) return null;

  // Nothing to apply a field edit to when only folders are selected.
  const noTestCases = selectedIds.size === 0;
  // Each half is dropped when it is zero, so a folder-only selection never has
  // to read "· 0 test cases" and the test-case-only callers are unchanged.
  const countParts: string[] = [];
  if (folderCount > 0) countParts.push(`${folderCount} folder${folderCount !== 1 ? 's' : ''}`);
  if (selectedIds.size > 0 || folderCount === 0) {
    countParts.push(`${selectedIds.size} test case${selectedIds.size !== 1 ? 's' : ''}`);
  }
  const countLabel = countParts.join(' · ');

  return (
    <>
      <div className="sticky bottom-0 z-20 flex items-center gap-3 px-3 py-2 bg-[var(--surface-300)]/85 backdrop-blur-sm border-t border-[var(--border-medium)] rounded-b-lg mt-1 shadow-[0_-8px_20px_rgba(0,0,0,0.08)]">
        <span className="text-sm font-medium text-[var(--accent)] flex-1 flex items-center gap-2">
          {statusUpdateSuccess ? (
            <>
              <svg className="w-4 h-4 text-[#1f8a65]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Updated!
            </>
          ) : (
            `${countLabel} selected`
          )}
        </span>
        {onSelectAll && (
          <button
            type="button"
            onClick={onSelectAll}
            className="text-xs text-[var(--accent)] hover:underline shrink-0"
          >
            Select all shown
          </button>
        )}
        <Button
          size="xs"
          variant="default"
          onClick={() => setMovePickerOpen(true)}
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
          </svg>
          Move to…
        </Button>
        <Button
          size="xs"
          variant="outline"
          disabled={noTestCases}
          title={noTestCases ? 'Select test cases to duplicate' : undefined}
          onClick={() => setDuplicateOpen(true)}
        >
          <Copy className="size-3.5" />
          Duplicate…
        </Button>
        <Button
          size="xs"
          variant="outline"
          disabled={noTestCases}
          title={noTestCases ? 'Select test cases to edit their priority' : undefined}
          onClick={() => setPriorityPickerOpen(true)}
        >
          <AlertTriangle className="size-3.5" />
          Priority…
        </Button>
        <Button
          size="xs"
          variant="outline"
          disabled={noTestCases}
          title={noTestCases ? 'Select test cases to edit their coverage' : undefined}
          onClick={() => setCoveragePickerOpen(true)}
        >
          Coverage…
        </Button>
        <Button
          size="xs"
          variant="outline"
          disabled={noTestCases}
          title={noTestCases ? 'Select test cases to edit their status' : undefined}
          onClick={() => setStatusPickerOpen(true)}
        >
          <Circle className="size-3.5" />
          Status…
        </Button>
        <Button
          size="xs"
          variant="destructive"
          onClick={() => setBulkDeleteConfirmOpen(true)}
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
          </svg>
          Delete
        </Button>
        <button
          type="button"
          onClick={onClear}
          className="text-xs text-[var(--accent)] hover:text-[var(--destructive)]"
        >
          Clear
        </button>
      </div>

      <ConfirmDialog
        open={bulkDeleteConfirmOpen}
        title={`Delete ${selectedIds.size} test case${selectedIds.size !== 1 ? 's' : ''}?`}
        description="Selected test cases will be permanently deleted. This action cannot be undone."
        loading={bulkDeleting}
        onConfirm={handleBulkDelete}
        onCancel={() => setBulkDeleteConfirmOpen(false)}
      />

      <Modal
        open={movePickerOpen}
        onClose={() => setMovePickerOpen(false)}
        title={`Move ${selectedIds.size} test case${selectedIds.size !== 1 ? 's' : ''} to…`}
      >
        {movePickerOpen && (
          <FolderPicker
            projectId={projectId}
            saving={movingSaving}
            onConfirm={handleMultiMove}
            onCancel={() => setMovePickerOpen(false)}
            excludeFolderId={excludeFolderId}
          />
        )}
      </Modal>

      <Modal
        open={duplicateOpen}
        onClose={() => setDuplicateOpen(false)}
        title={`Duplicate ${selectedIds.size} test case${selectedIds.size !== 1 ? 's' : ''} to…`}
      >
        {duplicateOpen && (
          <BulkDuplicateModal
            selectedIds={selectedIds}
            projectId={projectId}
            testSuiteId={selectedTestSuiteId}
            onCancel={() => setDuplicateOpen(false)}
            onFinished={({ created, complete, targetFolderId }) => {
              // A partial batch keeps the dialog open so its error stays
              // readable, but the copies that landed still need showing.
              if (complete) setDuplicateOpen(false);
              if (created === 0) return;
              if (complete) onClear();
              onRefresh();
              // The sidebar tree and its counts key off this; nothing else in a
              // test-case-only bulk action tells it anything changed.
              refreshFolders();
              // Last, so a caller that navigates away does so after the data
              // behind it has been told to refresh.
              if (complete) onDuplicated?.(targetFolderId);
            }}
          />
        )}
      </Modal>

      <Modal
        open={coveragePickerOpen}
        onClose={() => setCoveragePickerOpen(false)}
        title={`Set coverage for ${selectedIds.size} test case${selectedIds.size !== 1 ? 's' : ''}`}
        size="sm"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Automation Test Coverage</label>
            <Select value={coverageValue} onValueChange={(value) => setCoverageValue(value as any)}>
              <SelectTrigger className="h-9 w-full bg-[var(--background)]">
                <SelectValue>
                  <span className="inline-flex items-center gap-2">
                    <selectedCoverageOption.icon className="size-4 text-[var(--muted-foreground)]" />
                    <span>{selectedCoverageOption.label}</span>
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                {BULK_COVERAGE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    <span className="inline-flex items-center gap-2">
                      <option.icon className="size-4 text-[var(--muted-foreground)]" />
                      <span>{option.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={() => setCoveragePickerOpen(false)} disabled={coverageSaving}>Cancel</Button>
            <Button onClick={handleBulkCoverageUpdate} disabled={coverageSaving || selectedIds.size === 0}>
              {coverageSaving ? 'Updating…' : 'Update Coverage'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={priorityPickerOpen}
        onClose={() => setPriorityPickerOpen(false)}
        title={`Set priority for ${selectedIds.size} test case${selectedIds.size !== 1 ? 's' : ''}`}
        size="sm"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Priority</label>
            <Select value={priorityValue} onValueChange={(value) => setPriorityValue(value as any)}>
              <SelectTrigger className="h-9 w-full bg-[var(--background)]">
                <SelectValue>
                  <span className="inline-flex items-center gap-2">
                    <selectedPriorityOption.icon className="size-4 text-[var(--muted-foreground)]" />
                    <span>{selectedPriorityOption.label}</span>
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                {PRIORITY_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    <span className="inline-flex items-center gap-2">
                      <option.icon className="size-4 text-[var(--muted-foreground)]" />
                      <span>{option.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={() => setPriorityPickerOpen(false)} disabled={prioritySaving}>Cancel</Button>
            <Button onClick={handleBulkPriorityUpdate} disabled={prioritySaving || selectedIds.size === 0}>
              {prioritySaving ? 'Updating…' : 'Update Priority'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={statusPickerOpen}
        onClose={() => setStatusPickerOpen(false)}
        title={`Set status for ${selectedIds.size} test case${selectedIds.size !== 1 ? 's' : ''}`}
        size="sm"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Status</label>
            <Select value={statusValue} onValueChange={(value) => setStatusValue(value as any)}>
              <SelectTrigger className="h-9 w-full bg-[var(--background)]">
                <SelectValue>
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="size-3 rounded-full"
                      style={{ backgroundColor: STATUS_COLORS[statusValue] }}
                    />
                    <span className="capitalize">{statusValue}</span>
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                {STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="size-3 rounded-full"
                        style={{ backgroundColor: STATUS_COLORS[option.value] }}
                      />
                      <span>{option.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={() => setStatusPickerOpen(false)} disabled={statusSaving}>
              Cancel
            </Button>
            <Button
              onClick={handleBulkStatusUpdate}
              disabled={statusSaving || selectedIds.size === 0}
            >
              {statusSaving ? 'Updating…' : 'Update Status'}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
