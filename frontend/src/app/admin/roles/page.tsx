'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { rolesApi } from '@/lib/api/roles';
import type { ProjectRole } from '@/lib/api/users';
import { useAppStore } from '@/store';
import { ALL_SCOPES, SCOPE_GROUPS } from '@/lib/scopes';
import Button from '@/components/ui/Button';

const formatScopeLabel = (scope: string) =>
  scope
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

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
      <label className="flex items-center gap-2 text-[13px] font-medium text-[var(--muted)] cursor-pointer">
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
          <p className="text-[13px] font-semibold text-[var(--ink)] mb-1">{group.label}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {group.scopes.map((scope) => (
              <label key={scope} className="flex items-center gap-1.5 text-[13px] text-[var(--body)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={selected.includes(scope)}
                  onChange={() => toggle(scope)}
                  className="rounded"
                />
                {formatScopeLabel(scope)}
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
    <div className="border border-[var(--border)] rounded-lg p-4 space-y-4 bg-[var(--surface-card)]">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1">Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full text-sm border border-[var(--border)] rounded-md px-3 py-2 bg-[var(--card)] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
            placeholder="e.g. Read Only"
          />
        </div>
        <div>
          <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1">Description</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full text-sm border border-[var(--border)] rounded-md px-3 py-2 bg-[var(--card)] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
            placeholder="Optional description"
          />
        </div>
      </div>
      <div>
        <label className="block text-[13px] font-semibold text-[var(--ink)] mb-2">Scopes</label>
        <ScopeCheckboxes selected={scopes} onChange={setScopes} />
      </div>
      <div className="flex gap-2 justify-end">
        <Button variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant="cta"
          size="sm"
          onClick={() => onSave({ name, description, scopes })}
          disabled={!name.trim() || saving}
        >
          {saving ? 'Saving…' : 'Save'}
        </Button>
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
    return <div className="p-8 text-[var(--muted-foreground)]">Loading…</div>;
  }

  return (
    <div className="max-w-6xl mx-auto p-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-[var(--foreground)]">Roles</h1>
        {!showCreate && (
          <Button variant="cta" size="sm" onClick={() => setShowCreate(true)}>
            New Role
          </Button>
        )}
      </div>

      {error && (
        <div className="mb-4 px-3 py-2 rounded bg-[var(--destructive)]/10 text-[var(--destructive)] text-sm">
          {error}
        </div>
      )}

      {showCreate && (
        <div className="mb-6">
          <h2 className="text-sm font-semibold text-[var(--foreground)] mb-3">New Role</h2>
          <RoleForm
            onSave={handleCreate}
            onCancel={() => setShowCreate(false)}
            saving={creating}
          />
        </div>
      )}

      <div className="space-y-3">
        {roles.map((role) => (
          <div key={role.id} className="border border-[var(--border)] rounded-lg bg-[var(--surface-card)]">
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
                      <span className="font-medium text-[var(--foreground)]">{role.name}</span>
                      {role.isSystem && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-[var(--surface-strong)] text-[var(--muted)]">
                          Built-in
                        </span>
                      )}
                    </div>
                    {role.description && (
                      <p className="text-[13px] text-[var(--muted-foreground)] mb-2">{role.description}</p>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {role.scopes.slice(0, 8).map((s) => (
                        <span
                          key={s}
                          className="inline-flex items-center rounded-full border border-[var(--hairline)] bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink)]"
                        >
                          {formatScopeLabel(s)}
                        </span>
                      ))}
                      {role.scopes.length > 8 && (
                        <span className="inline-flex items-center rounded-full border border-[var(--hairline)] bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                          +{role.scopes.length - 8} more
                        </span>
                      )}
                    </div>
                  </div>
                  {!role.isSystem && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => setEditingId(role.id)}
                        className="text-[13px] text-[var(--accent)] hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(role.id)}
                        className="text-[13px] text-[var(--destructive)] hover:underline"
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
