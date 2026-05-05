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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Name is required');
    setLoading(true);
    setError('');
    try {
      const res = suite
        ? await testSuitesApi.update(projectId, suite.id, { name, description })
        : await testSuitesApi.create(projectId, { name, description });
      onSuccess(res.data);
    } catch (err: any) {
      setError(err.message || 'Failed to save test suite');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2 text-xs">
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
      <div className="flex justify-end gap-1.5 pt-1">
        <Button type="button" variant="secondary" size="xs" onClick={onCancel}>Cancel</Button>
        <Button type="submit" size="xs" disabled={loading}>
          {loading ? 'Saving...' : suite ? 'Update' : 'Create'}
        </Button>
      </div>
    </form>
  );
}
