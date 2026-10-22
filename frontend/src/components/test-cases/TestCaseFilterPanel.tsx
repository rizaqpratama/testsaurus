'use client';

import Button from '@/components/ui/Button';
import TestCaseFilterControls from './TestCaseFilterControls';
import { isFilterEmpty, type TestCaseFilterValue } from './hooks/useTestCaseFilter';

/** Shared Search/Clear actions; callers supply scope-specific behavior. */
export default function TestCaseFilterPanel({ projectId, draft, onDraftChange, onApply, onClear, isApplied, loading,
  emptySearchTitle = 'Load every test case in this project',
}: {
  projectId: number;
  draft: TestCaseFilterValue;
  onDraftChange: (next: TestCaseFilterValue) => void;
  onApply: () => void;
  onClear: () => void;
  isApplied: boolean;
  loading: boolean;
  emptySearchTitle?: string;
}) {
  return <TestCaseFilterControls projectId={projectId} draft={draft} onDraftChange={onDraftChange} onSearch={onApply} actions={<>
    <Button type="button" size="sm" variant="cta" onClick={onApply} disabled={loading}
      title={isFilterEmpty(draft) ? emptySearchTitle : undefined}>Search</Button>
    {isApplied && <Button type="button" size="sm" variant="outline" onClick={onClear} disabled={loading}>Clear</Button>}
  </>} />;
}
