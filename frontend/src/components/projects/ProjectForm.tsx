'use client';

import { useState } from 'react';
import { projectsApi } from '@/lib/api/projects';
import type { Project } from '@/types';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';

const COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ef4444', '#14b8a6'];

interface ProjectFormProps {
  project?: Project;
  onSuccess: (p: Project) => void;
  onCancel: () => void;
}

export default function ProjectForm({ project, onSuccess, onCancel }: ProjectFormProps) {
  const [name, setName] = useState(project?.name || '');
  const [description, setDescription] = useState(project?.description || '');
  const [color, setColor] = useState(project?.color || COLORS[0]);
  const [tcPrefix, setTcPrefix] = useState(project?.tcPrefix || '');
  const [prefixError, setPrefixError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handlePrefixChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    setTcPrefix(val);
    if (val && !/^[A-Z0-9]{1,10}$/.test(val)) {
      setPrefixError('1–10 uppercase letters and numbers only');
    } else {
      setPrefixError('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Name is required');
    if (prefixError) return;
    setLoading(true);
    setError('');
    try {
      const payload: Partial<Project> = { name, description, color, tcPrefix: tcPrefix || null };
      const res = project
        ? await projectsApi.update(project.id, payload)
        : await projectsApi.create(payload);
      onSuccess(res.data);
    } catch (err: any) {
      setError(err.message || 'Failed to save project');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Input
        label="Project name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="My Project"
        error={error}
        autoFocus
      />
      <Input
        label="Description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Optional description"
      />
      <div className="flex flex-col gap-1">
        <Input
          label="Reference prefix"
          value={tcPrefix}
          onChange={handlePrefixChange}
          placeholder="e.g. CS, CORE"
          maxLength={10}
          error={prefixError}
        />
        {tcPrefix ? (
          <p className="text-xs text-gray-500">
            Test cases will be referenced as <span className="font-mono">{tcPrefix}-1</span>, <span className="font-mono">{tcPrefix}-2</span>…
          </p>
        ) : (
          <p className="text-xs text-gray-500">Leave blank to use the default <span className="font-mono">TC-N</span> format.</p>
        )}
        {project?.tcPrefix && tcPrefix !== project.tcPrefix && (
          <p className="text-xs text-amber-600">Changing the prefix only affects new test cases.</p>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Color</label>
        <div className="flex gap-2 flex-wrap">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className="w-7 h-7 rounded-full border-2 transition-all"
              style={{
                backgroundColor: c,
                borderColor: color === c ? '#1e40af' : 'transparent',
              }}
              onClick={() => setColor(c)}
            />
          ))}
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={loading}>
          {loading ? 'Saving...' : project ? 'Update' : 'Create'}
        </Button>
      </div>
    </form>
  );
}
