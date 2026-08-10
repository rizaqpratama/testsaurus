'use client';

import { useState } from 'react';
import { foldersApi } from '@/lib/api/folders';
import type { Folder } from '@/types';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';

interface FolderFormProps {
  projectId: number;
  parentId?: number;
  testSuiteId?: number;
  folder?: Folder;
  onSuccess: (f: Folder) => void;
  onCancel: () => void;
}

export default function FolderForm({ projectId, parentId, testSuiteId, folder, onSuccess, onCancel }: FolderFormProps) {
  const [name, setName] = useState(folder?.name || '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Name is required');
    setLoading(true);
    setError('');
    const trimmedName = name.trim();
    try {
      const res = folder
        ? await foldersApi.update(projectId, folder.id, { name: trimmedName })
        : await foldersApi.create(projectId, { name: trimmedName, parentId, testSuiteId });
      onSuccess(res.data);
    } catch (err: any) {
      setError(err.message || 'Failed to save folder');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Input
        label="Folder name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="e.g. Authentication"
        error={error}
        autoFocus
      />
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={loading}>
          {loading ? 'Saving...' : folder ? 'Update' : 'Create'}
        </Button>
      </div>
    </form>
  );
}
