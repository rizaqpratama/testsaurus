'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { rolesApi } from '@/lib/api/roles';
import type { ProjectRole } from '@/lib/api/users';
import { useAppStore } from '@/store';
import { ALL_SCOPES, SCOPE_GROUPS } from '@/lib/scopes';

function ScopeCheckboxes({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (scopes: string[]) => void;
}) {
  function toggle(scope: string) {
    if (selected.includes(scope)) {
      onChange(selected.filter((s) => s !== scope));
    } else {
      onChange([...selected, scope]);
    }
  }

  const allSelected = ALL_SCOPES.every((s) => selected.includes(s));

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-xs font-medium text-gray-600 dark:text-gray-400 cursor-pointer">
        <input
          type="checkbox"
          checked={allSelected}
          onChange={() => onChange(allSelected ? [] : ALL_SCOPES)}
          className="rounded"
        />
        Select all
      </label>
      {SCOPE_GROUPS.map((group) => (
        <div key={group.label}>
          <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1">{group.label}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {group.scopes.map((scope) => (
              <label key={scope} className="flex items-center gap-1.5 text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selected.includes(scope)}
                  onChange={() => toggle(scope)}
                  className="rounded"
                />
                {scope.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function RoleForm({
  initial,
  onSave,
  onCancel,
  saving,
}: {
  initial?: { name: string; description: string; scopes: string[] };
  onSave: (data: { name: string; description: string; scopes: string[] }) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [scopes, setScopes] = useState<string[]>(initial?.scopes ?? []);

  return (
    <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full text-sm border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
            placeholder="e.g. Read Only"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Description</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full text-sm border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
            placeholder="Optional description"
          />
        </div>
      </div>
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-2">Scopes</label>
        <ScopeCheckboxes selected={scopes} onChange={setScopes} />
      </div>
      <div className="flex gap-2 justify-end">
        <button
          onClick={onCancel}
          className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800"
        >
          Cancel
        </button>
        <button
          onClick={() => onSave({ name, description, scopes })}
          disabled={!name.trim() || saving}
          className="px-3 py-1.5 text-sm rounded bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
}

export default function AdminRolesPage() {
  const router = useRouter();
  const { currentUser, userReady } = useAppStore();
  const [roles, setRoles] = useState<ProjectRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const isSuperAdmin = currentUser?.isSuperAdmin ?? false;

  useEffect(() => {
    if (!userReady) return;
    if (!isSuperAdmin) {
      router.replace('/');
      return;
    }
    rolesApi.list()
      .then((r) => setRoles(r.data))
      .finally(() => setLoading(false));
  }, [isSuperAdmin, router, userReady]);

  async function handleCreate(data: { name: string; description: string; scopes: string[] }) {
    setCreating(true);
    setError(null);
    try {
      const res = await rolesApi.create(data);
      setRoles((prev) => [...prev, res.data]);
      setShowCreate(false);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create role');
    } finally {
      setCreating(false);
    }
  }

  async function handleUpdate(id: number, data: { name: string; description: string; scopes: string[] }) {
    setSaving(true);
    setError(null);
    try {
      const res = await rolesApi.update(id, data);
      setRoles((prev) => prev.map((r) => r.id === id ? res.data : r));
      setEditingId(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update role');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    setError(null);
    try {
      await rolesApi.remove(id);
      setRoles((prev) => prev.filter((r) => r.id !== id));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to delete role');
    }
  }

  if (loading) {
    return <div className="p-8 text-gray-400">Loading…</div>;
  }

  return (
    <div className="max-w-3xl mx-auto p-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">Roles</h1>
        {!showCreate && (
          <button
            onClick={() => setShowCreate(true)}
            className="px-3 py-1.5 text-sm rounded bg-brand-600 text-white hover:bg-brand-700"
          >
            New Role
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 px-3 py-2 rounded bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm">
          {error}
        </div>
      )}

      {showCreate && (
        <div className="mb-6">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">New Role</h2>
          <RoleForm
            onSave={handleCreate}
            onCancel={() => setShowCreate(false)}
            saving={creating}
          />
        </div>
      )}

      <div className="space-y-3">
        {roles.map((role) => (
          <div key={role.id} className="border border-gray-200 dark:border-gray-700 rounded-lg">
            {editingId === role.id ? (
              <div className="p-4">
                <RoleForm
                  initial={{ name: role.name, description: role.description ?? '', scopes: role.scopes }}
                  onSave={(data) => handleUpdate(role.id, data)}
                  onCancel={() => setEditingId(null)}
                  saving={saving}
                />
              </div>
            ) : (
              <div className="px-4 py-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium text-gray-900 dark:text-gray-100">{role.name}</span>
                      {role.isSystem && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                          Built-in
                        </span>
                      )}
                    </div>
                    {role.description && (
                      <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">{role.description}</p>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {role.scopes.slice(0, 8).map((s) => (
                        <span key={s} className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-brand-50 text-brand-600 dark:bg-brand-900/20 dark:text-brand-400">
                          {s}
                        </span>
                      ))}
                      {role.scopes.length > 8 && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                          +{role.scopes.length - 8} more
                        </span>
                      )}
                    </div>
                  </div>
                  {!role.isSystem && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => setEditingId(role.id)}
                        className="text-xs text-brand-600 dark:text-brand-400 hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(role.id)}
                        className="text-xs text-red-500 hover:text-red-700 dark:hover:text-red-400"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
