'use client';

import { useState } from 'react';
import { testSuitesApi } from '@/lib/api/test-suites';
import type { TestSuite } from '@/types';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';

interface TestSuiteFormProps {
  projectId: number;
  suite?: TestSuite;
  onSuccess: (s: TestSuite) => void;
  onCancel: () => void;
}

export default function TestSuiteForm({ projectId, suite, onSuccess, onCancel }: TestSuiteFormProps) {
  const [name, setName] = useState(suite?.name || '');
  const [description, setDescription] = useState(suite?.description || '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [bambooPlanUrl, setBambooPlanUrl] = useState(suite?.bambooPlanUrl || '');
  const [bambooBuildUrl, setBambooBuildUrl] = useState(suite?.bambooBuildUrl || '');
  const [bitbucketUrl, setBitbucketUrl] = useState(suite?.bitbucketUrl || '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Name is required');
    setLoading(true);
    setError('');
    try {
      const res = suite
        ? await testSuitesApi.update(projectId, suite.id, {
            name,
            description,
            bambooPlanUrl: bambooPlanUrl.trim() || undefined,
            bambooBuildUrl: bambooBuildUrl.trim() || undefined,
            bitbucketUrl: bitbucketUrl.trim() || undefined,
          })
        : await testSuitesApi.create(projectId, {
            name,
            description,
            bambooPlanUrl: bambooPlanUrl.trim() || undefined,
            bambooBuildUrl: bambooBuildUrl.trim() || undefined,
            bitbucketUrl: bitbucketUrl.trim() || undefined,
          });
      onSuccess(res.data);
    } catch (err: any) {
      setError(err.message || 'Failed to save test suite');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 text-xs">
      {/* ─── General ─────────────────────────────────────────────── */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-[var(--ink)]">General</h3>
        <Input
          label="Suite name"
          labelClassName="text-xs"
          className="h-7 text-xs px-2 py-1"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Mobile App"
          error={error}
          autoFocus
        />
        <Input
          label="Description"
          labelClassName="text-xs"
          className="h-7 text-xs px-2 py-1"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional description"
        />
      </div>

      {/* ─── Automation integration ───────────────────────────────── */}
      <div className="space-y-3 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3">
        <h3 className="text-xs font-semibold text-[var(--ink)]">Automation integration</h3>

        {/* Bamboo */}
        <div className="space-y-2">
          <h4 className="text-[11px] font-medium text-[var(--muted)]">Bamboo</h4>
          <Input
            label="Plan URL"
            labelClassName="text-xs"
            className="h-7 text-xs px-2 py-1"
            value={bambooPlanUrl}
            onChange={(e) => setBambooPlanUrl(e.target.value)}
            placeholder="https://bamboo.example.com/browse/PROJ-PLAN"
          />
          <Input
            label="Build URL"
            labelClassName="text-xs"
            className="h-7 text-xs px-2 py-1"
            value={bambooBuildUrl}
            onChange={(e) => setBambooBuildUrl(e.target.value)}
            placeholder="https://bamboo.example.com/browse/PROJ-PLAN-123"
          />
        </div>

        {/* Bitbucket */}
        <div className="space-y-2">
          <h4 className="text-[11px] font-medium text-[var(--muted)]">Bitbucket</h4>
          <Input
            label="Repository URL"
            labelClassName="text-xs"
            className="h-7 text-xs px-2 py-1"
            value={bitbucketUrl}
            onChange={(e) => setBitbucketUrl(e.target.value)}
            placeholder="https://bitbucket.org/workspace/repo"
          />
        </div>
      </div>

      {/* ─── Actions ──────────────────────────────────────────────── */}
      <div className="flex justify-end gap-1.5 pt-1">
        <Button type="button" variant="secondary" size="xs" onClick={onCancel}>Cancel</Button>
        <Button type="submit" size="xs" disabled={loading}>
          {loading ? 'Saving...' : suite ? 'Update' : 'Create'}
        </Button>
      </div>
    </form>
  );
}
