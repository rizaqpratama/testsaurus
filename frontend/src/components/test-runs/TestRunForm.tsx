'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Folder, TestCase, TestSuite } from '@/types';
import { testRunsApi } from '@/lib/api/test-runs';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import TestCaseSelector from './TestCaseSelector';

interface Props {
  projectId: number;
  folders: Folder[];
  testCases: TestCase[];
  testSuites: TestSuite[];
}

export default function TestRunForm({ projectId, folders, testCases, testSuites }: Props) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [executionMode, setExecutionMode] = useState<'manual' | 'automated'>('manual');
  const [scopeType, setScopeType] = useState<'explicit' | 'full'>('explicit');
  const defaultSuiteId = testSuites.find((s) => s.isDefault)?.id;
  const [testSuiteId, setTestSuiteId] = useState<number | undefined>(defaultSuiteId);
  const [branch, setBranch] = useState('main');
  const [commit, setCommit] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suiteFolderIds = new Set(
    folders.filter((folder) => folder.testSuiteId === testSuiteId).map((folder) => folder.id),
  );
  const suiteTestCases = testCases.filter((tc) => tc.folderId != null && suiteFolderIds.has(tc.folderId));
  const suiteFolders = folders.filter((folder) => folder.testSuiteId === testSuiteId);

  useEffect(() => {
    const allowedIds = new Set(suiteTestCases.map((tc) => tc.id));
    setSelectedIds((prev) => prev.filter((id) => allowedIds.has(id)));
  }, [testSuiteId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (scopeType === 'explicit' && selectedIds.length === 0) {
      setError('Please select at least one test case.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await testRunsApi.create(projectId, {
        name: name.trim(),
        description: description.trim() || undefined,
        testCaseIds: scopeType === 'full' ? suiteTestCases.map((tc) => tc.id) : selectedIds,
        testSuiteId,
        executionMode,
        scope: scopeType === 'full' ? 'full' : 'subset',
        scopeFilter: scopeType === 'full' ? { type: 'full' } : { type: 'explicit', testCaseIds: selectedIds },
        branch: executionMode === 'automated' ? branch.trim() || 'main' : undefined,
        commit: executionMode === 'automated' ? commit.trim() || undefined : undefined,
      });
      router.push(`/projects/${projectId}/test-runs/${res.data.id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to create test run.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Name <span className="text-[var(--destructive)]">*</span>
        </label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Sprint 12 Regression"
          required
          data-testid="test-run-form-name"
        />
      </div>

      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Description
        </label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional description…"
          rows={3}
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus:border-ring focus:ring-3 focus:ring-ring/20 dark:bg-input/30 resize-none"
          data-testid="test-run-form-description"
        />
      </div>

      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Test Suite
        </label>
        <select
          value={testSuiteId ?? ''}
          onChange={(e) => setTestSuiteId(e.target.value ? Number(e.target.value) : undefined)}
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm"
        >
          {testSuites.map((suite) => (
            <option key={suite.id} value={suite.id}>
              {suite.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Execution Mode
        </label>
        <div className="flex items-center gap-4 rounded-lg border border-input bg-transparent px-3 py-2 text-sm">
          <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
            <input
              type="radio"
              name="executionMode"
              value="manual"
              checked={executionMode === 'manual'}
              onChange={() => setExecutionMode('manual')}
            />
            Manual
          </label>
          <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
            <input
              type="radio"
              name="executionMode"
              value="automated"
              checked={executionMode === 'automated'}
              onChange={() => setExecutionMode('automated')}
            />
            Automated
          </label>
        </div>
      </div>

      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Scope
        </label>
        <div className="flex items-center gap-4 rounded-lg border border-input bg-transparent px-3 py-2 text-sm">
          <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
            <input
              type="radio"
              name="scopeType"
              value="explicit"
              checked={scopeType === 'explicit'}
              onChange={() => setScopeType('explicit')}
            />
            Selected test cases
          </label>
          <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
            <input
              type="radio"
              name="scopeType"
              value="full"
              checked={scopeType === 'full'}
              onChange={() => setScopeType('full')}
            />
            Full suite
          </label>
        </div>
      </div>

      {executionMode === 'automated' && (
        <>
          <div className="space-y-1">
            <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Branch
            </label>
            <Input
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="main"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Commit (optional)
            </label>
            <Input
              value={commit}
              onChange={(e) => setCommit(e.target.value)}
              placeholder="abc123def"
            />
          </div>
        </>
      )}

      {scopeType === 'explicit' && (
        <div className="space-y-1">
          <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
            Test Cases <span className="text-[var(--destructive)]">*</span>
          </label>
          <TestCaseSelector
            folders={suiteFolders}
            testCases={suiteTestCases}
            selected={selectedIds}
            onChange={setSelectedIds}
          />
        </div>
      )}

      {error && (
        <p className="text-sm text-[var(--destructive)]">{error}</p>
      )}

      <div className="flex gap-3 pt-2">
        <Button type="submit" disabled={saving || !name.trim() || !testSuiteId} data-testid="test-run-form-submit">
          {saving ? 'Creating…' : 'Create Test Run'}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push(`/projects/${projectId}/test-runs`)}
          data-testid="test-run-form-cancel"
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
