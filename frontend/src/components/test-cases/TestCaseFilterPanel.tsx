'use client';

import Button from '@/components/ui/Button';
import TestCaseFilterControls from './TestCaseFilterControls';
import { isFilterEmpty, type TestCaseFilterValue } from './hooks/useTestCaseFilter';

/** Search/Clear actions stay with the test case explorer, outside the reusable inputs. */
export default function TestCaseFilterPanel({ projectId, draft, onDraftChange, onApply, onClear, isApplied, loading }: {
  projectId: number;
  draft: TestCaseFilterValue;
  onDraftChange: (next: TestCaseFilterValue) => void;
  onApply: () => void;
  onClear: () => void;
  isApplied: boolean;
  loading: boolean;
}) {
  return <TestCaseFilterControls projectId={projectId} draft={draft} onDraftChange={onDraftChange} onSearch={onApply} actions={<>
    <Button type="button" size="sm" variant="cta" onClick={onApply} disabled={loading}
      title={isFilterEmpty(draft) ? 'Load every test case in this project' : undefined}>Search</Button>
    {isApplied && <Button type="button" size="sm" variant="outline" onClick={onClear} disabled={loading}>Clear</Button>}
  </>} />;
}
