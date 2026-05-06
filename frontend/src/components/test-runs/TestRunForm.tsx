'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Folder, TestCase } from '@/types';
import { testRunsApi } from '@/lib/api/test-runs';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import TestCaseSelector from './TestCaseSelector';

interface Props {
  projectId: number;
  folders: Folder[];
  testCases: TestCase[];
}

export default function TestRunForm({ projectId, folders, testCases }: Props) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (selectedIds.length === 0) {
      setError('Please select at least one test case.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await testRunsApi.create(projectId, {
        name: name.trim(),
        description: description.trim() || undefined,
        testCaseIds: selectedIds,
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
          Test Cases <span className="text-[var(--destructive)]">*</span>
        </label>
        <TestCaseSelector
          folders={folders}
          testCases={testCases}
          selected={selectedIds}
          onChange={setSelectedIds}
        />
      </div>

      {error && (
        <p className="text-sm text-[var(--destructive)]">{error}</p>
      )}

      <div className="flex gap-3 pt-2">
        <Button type="submit" disabled={saving || !name.trim()} data-testid="test-run-form-submit">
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
