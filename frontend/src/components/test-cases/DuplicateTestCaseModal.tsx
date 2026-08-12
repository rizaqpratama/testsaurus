'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { testCasesApi } from '@/lib/api/test-cases';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import DuplicateTitleWarning from './DuplicateTitleWarning';
import { useDuplicateTitleCheck } from './hooks/useDuplicateTitleCheck';
import { stripCopySuffix } from '@/lib/copy-title';

export interface DuplicateTestCasePayload {
  testCaseId: number;
  projectId: number;
  title: string;
}

/** How many "Title (n)" candidates to probe before giving up on a numbered name. */
const MAX_SUFFIX_PROBES = 20;

/**
 * Proposes the first "Base (n)" title with no conflict anywhere in the project.
 *
 * One test case, so one probe per candidate is affordable; the bulk path can't
 * pay that and instead scopes uniqueness to the destination folder with a single
 * fetch (see BulkDuplicateModal). Both share `stripCopySuffix` so neither stacks
 * suffixes: duplicating "Foo (1)" proposes "Foo (2)", not "Foo (1) (1)".
 */
async function proposeCopyTitle(projectId: number, sourceTitle: string): Promise<string> {
  const base = stripCopySuffix(sourceTitle);
  for (let n = 1; n <= MAX_SUFFIX_PROBES; n++) {
    const candidate = `${base} (${n})`;
    try {
      const res = await testCasesApi.findTitleConflicts(projectId, candidate);
      if (res.data.length === 0) return candidate;
    } catch {
      return candidate;
    }
  }
  return `${base} (copy)`;
}

interface Props {
  payload: DuplicateTestCasePayload;
  onSuccess: () => void;
  onCancel: () => void;
}

export default function DuplicateTestCaseModal({ payload, onSuccess, onCancel }: Props) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [proposing, setProposing] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  // Once the user types, the async proposal must not clobber their input.
  const userEditedRef = useRef(false);

  const { duplicates } = useDuplicateTitleCheck(payload.projectId, title, {});

  useEffect(() => {
    let cancelled = false;
    proposeCopyTitle(payload.projectId, payload.title).then((proposed) => {
      if (cancelled) return;
      setProposing(false);
      if (!userEditedRef.current) setTitle(proposed);
    });
    return () => { cancelled = true; };
  }, [payload.projectId, payload.title]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return setError('Name is required');

    setSubmitting(true);
    setError('');
    try {
      const res = await testCasesApi.duplicate(payload.testCaseId, { title: trimmed });
      onSuccess();
      router.push(`/projects/${payload.projectId}/test-cases/${res.data.id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to duplicate test case');
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <p className="text-sm text-[var(--muted-foreground)]">
        A copy of <span className="font-medium text-[var(--foreground)]">{payload.title}</span> will
        be created in the same folder with its steps, metadata and tags.
      </p>

      <div>
        <Input
          label="New name"
          value={title}
          onChange={(e) => { userEditedRef.current = true; setTitle(e.target.value); }}
          placeholder={proposing ? 'Suggesting a name…' : 'Name for the copy'}
          autoFocus
        />
        <DuplicateTitleWarning projectId={payload.projectId} duplicates={duplicates} />
      </div>

      {error && <p className="text-sm text-[var(--destructive)]">{error}</p>}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="cta" size="sm" disabled={submitting || !title.trim()}>
          {submitting ? 'Duplicating…' : 'Duplicate'}
        </Button>
      </div>
    </form>
  );
}
