'use client';

import { useEffect, useState, useCallback } from 'react';
import type { Folder, TestCase } from '@/types';
import { foldersApi } from '@/lib/api/folders';
import { testCasesApi } from '@/lib/api/test-cases';
import Spinner from '@/components/ui/Spinner';
import Button from '@/components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/Dialog';
import TestCaseSelector from './TestCaseSelector';

interface AddTestCasesModalProps {
  open: boolean;
  onClose: () => void;
  projectId: number;
  existingTestCaseIds: number[];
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

export default function AddTestCasesModal({
  open,
  onClose,
  projectId,
  existingTestCaseIds,
  onAdd,
}: AddTestCasesModalProps) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [foldersRes, tcRes] = await Promise.all([
        foldersApi.getTree(projectId),
        testCasesApi.listByProject(projectId, { limit: 1000 }),
      ]);
      setFolders(flattenFolders(foldersRes.data));
      setTestCases(tcRes.data.filter((tc) => !tc.isEmbedded));
    } catch {
      // silently fail; empty state will show
      setFolders([]);
      setTestCases([]);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (open) {
      setSelected([]);
      loadData();
    }
  }, [open, loadData]);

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

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto" aria-labelledby="add-test-cases-title">
        <DialogHeader>
          <DialogTitle id="add-test-cases-title">Add test cases to run</DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : (
          <TestCaseSelector
            folders={folders}
            testCases={testCases}
            selected={selected}
            excludedIds={existingTestCaseIds}
            onChange={setSelected}
          />
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={submitting}
            data-testid="add-test-cases-cancel"
          >
            Cancel
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={selected.length === 0 || submitting}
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
