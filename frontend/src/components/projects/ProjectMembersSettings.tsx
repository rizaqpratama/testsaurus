'use client';

import { useEffect, useRef, useState } from 'react';
import { usersApi } from '@/lib/api/users';
import { rolesApi } from '@/lib/api/roles';
import type { AppUser, ProjectMember, ProjectRole } from '@/lib/api/users';

function RoleBadges({ roles }: { roles: ProjectRole[] }) {
  if (roles.length === 0) {
    return <span className="text-xs text-[var(--muted-foreground)]">No roles</span>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {roles.map((r) => (
        <span key={r.id} className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-[var(--chart-3)]/20 text-[var(--chart-3)]">
          {r.name}
        </span>
      ))}
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <div className="w-8 h-8 rounded-full bg-[var(--accent)]/20 text-[var(--accent)] flex items-center justify-center text-sm font-semibold shrink-0">
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

function RoleMultiSelect({
  allRoles,
  selectedIds,
  onChange,
}: {
  allRoles: ProjectRole[];
  selectedIds: number[];
  onChange: (ids: number[]) => void;
}) {
  function toggle(id: number) {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((r) => r !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {allRoles.map((r) => {
        const selected = selectedIds.includes(r.id);
        return (
          <button
            key={r.id}
            type="button"
            onClick={() => toggle(r.id)}
            className={`px-2 py-0.5 rounded text-xs font-medium border transition-colors ${
              selected
                ? 'bg-[var(--accent)] text-[var(--card)] border-[var(--accent)]'
                : 'border-[var(--border)] text-[var(--muted-foreground)] hover:border-[var(--accent)]'
            }`}
          >
            {r.name}
          </button>
        );
      })}
    </div>
  );
}

function UserSelect({
  users,
  selectedId,
  onSelect,
}: {
  users: AppUser[];
  selectedId: number | '';
  onSelect: (id: number | '') => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedUser = users.find((u) => u.id === selectedId);
  const filtered = users.filter(
    (u) =>
      u.name.toLowerCase().includes(query.toLowerCase()) ||
      u.email.toLowerCase().includes(query.toLowerCase()),
  );

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <div
        className="flex items-center min-h-[34px] px-2 py-1.5 border border-[var(--border)] rounded-lg cursor-text bg-[var(--card)] focus-within:border-[var(--accent)] focus-within:shadow-[rgba(0,0,0,0.1)_0px_4px_12px]"
        onClick={() => setOpen(true)}
      >
        <span className="flex-1 text-sm text-[var(--foreground)] truncate">
          {selectedUser ? (
            <span>{selectedUser.name} <span className="text-[var(--muted-foreground)]">({selectedUser.email})</span></span>
          ) : (
            <span className="text-[var(--muted-foreground)]">Search users…</span>
          )}
        </span>
        <svg className="w-3 h-3 text-[var(--muted-foreground)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </div>

      {open && (
        <div className="absolute z-50 top-full left-0 mt-1 w-full max-h-56 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--popover)] shadow-[rgba(0,0,0,0.14)_0px_28px_70px,rgba(0,0,0,0.1)_0px_14px_32px]">
          <div className="p-1.5 border-b border-[var(--border)]">
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search users…"
              className="w-full text-sm bg-transparent outline-none text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]"
            />
          </div>

          {filtered.map((user) => (
            <button
              key={user.id}
              type="button"
              onClick={() => { onSelect(user.id); setOpen(false); setQuery(''); }}
              className={`w-full flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-[var(--surface-300)] ${
                selectedId === user.id ? 'bg-[var(--surface-300)]' : ''
              }`}
            >
              <div className="w-6 h-6 rounded-full bg-[var(--accent)]/20 text-[var(--accent)] flex items-center justify-center text-xs font-semibold shrink-0">
                {user.name.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm text-[var(--foreground)] truncate">{user.name}</div>
                <div className="text-xs text-[var(--muted-foreground)] truncate">{user.email}</div>
              </div>
              {selectedId === user.id && (
                <svg className="w-4 h-4 text-[var(--accent)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              )}
            </button>
          ))}

          {filtered.length === 0 && (
            <p className="px-3 py-2 text-sm text-[var(--muted-foreground)]">No users found</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function ProjectMembersSettings({ projectId }: { projectId: number }) {
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [allUsers, setAllUsers] = useState<AppUser[]>([]);
  const [allRoles, setAllRoles] = useState<ProjectRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [addUserId, setAddUserId] = useState<number | ''>('');
  const [addRoleIds, setAddRoleIds] = useState<number[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingRoles, setEditingRoles] = useState<Record<number, number[]>>({});

  useEffect(() => {
    setLoading(true);
    Promise.all([
      usersApi.getProjectMembers(projectId),
      usersApi.listUsers(),
      rolesApi.list(),
    ])
      .then(([membersRes, usersRes, rolesRes]) => {
        setMembers(membersRes.data);
        setAllUsers(usersRes.data);
        setAllRoles(rolesRes.data);
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Failed to load members settings.');
      })
      .finally(() => setLoading(false));
  }, [projectId]);

  const sortedMembers = [...members].sort((a, b) => a.user.name.localeCompare(b.user.name));
  const memberUserIds = new Set(members.map((m) => m.userId));
  const availableUsers = allUsers
    .filter((u) => !memberUserIds.has(u.id))
    .sort((a, b) => a.name.localeCompare(b.name));

  async function handleAdd() {
    if (!addUserId) return;
    setAdding(true);
    setError(null);
    try {
      const res = await usersApi.addProjectMember(projectId, { userId: Number(addUserId), roleIds: addRoleIds });
      setMembers((prev) => [...prev, res.data]);
      setAddUserId('');
      setAddRoleIds([]);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to add member');
    } finally {
      setAdding(false);
    }
  }

  function startEditRoles(m: ProjectMember) {
    setEditingRoles((prev) => ({ ...prev, [m.userId]: m.roles.map((r) => r.id) }));
  }

  async function saveRoles(userId: number) {
    const roleIds = editingRoles[userId] ?? [];
    try {
      const res = await usersApi.updateMemberRoles(projectId, userId, roleIds);
      setMembers((prev) => prev.map((m) => (m.userId === userId ? res.data : m)));
      setEditingRoles((prev) => {
        const next = { ...prev };
        delete next[userId];
        return next;
      });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update roles');
    }
  }

  async function handleRemove(userId: number) {
    try {
      await usersApi.removeMember(projectId, userId);
      setMembers((prev) => prev.filter((m) => m.userId !== userId));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to remove member');
    }
  }

  if (loading) return <p className="text-sm text-[var(--muted-foreground)]">Loading members settings…</p>;

  return (
    <div className="space-y-4">
      {error && (
        <div className="px-3 py-2 rounded bg-[var(--destructive)]/10 text-[var(--destructive)] text-sm">
          {error}
        </div>
      )}

      <div className="border border-[var(--border)] rounded-lg overflow-hidden">
        {members.length === 0 ? (
          <p className="px-4 py-6 text-sm text-[var(--muted-foreground)] text-center">No members yet</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-[var(--surface-200)] border-b border-[var(--border)]">
              <tr>
                <th className="px-4 py-2 text-left text-[var(--caption)] font-semibold text-[var(--ink)]">User</th>
                <th className="px-4 py-2 text-left text-[var(--caption)] font-semibold text-[var(--ink)]">Roles</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {sortedMembers.map((m) => {
                const isEditing = m.userId in editingRoles;
                return (
                  <tr key={m.id} className="bg-[var(--card)]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={m.user.name} />
                        <div>
                          <div className="font-medium text-[var(--foreground)]">{m.user.name}</div>
                          <div className="text-xs text-[var(--muted-foreground)]">{m.user.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {isEditing ? (
                        <div className="space-y-2">
                          <RoleMultiSelect
                            allRoles={allRoles}
                            selectedIds={editingRoles[m.userId]}
                            onChange={(ids) => setEditingRoles((prev) => ({ ...prev, [m.userId]: ids }))}
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={() => saveRoles(m.userId)}
                              className="text-xs px-2 py-0.5 rounded bg-[var(--accent)] text-[var(--card)] hover:opacity-90"
                            >
                              Save
                            </button>
                            <button
                              onClick={() => setEditingRoles((prev) => {
                                const next = { ...prev };
                                delete next[m.userId];
                                return next;
                              })}
                              className="text-xs px-2 py-0.5 rounded border border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--surface-200)]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button onClick={() => startEditRoles(m)} className="text-left hover:opacity-75">
                          <RoleBadges roles={m.roles} />
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => handleRemove(m.userId)}
                        className="p-1 rounded text-[var(--muted-foreground)] hover:text-[var(--destructive)] transition-colors"
                        title="Remove member"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" /><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" /><line x1="10" x2="10" y1="11" y2="17" /><line x1="14" x2="14" y1="11" y2="17" />
                        </svg>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="border border-[var(--border)] rounded-lg p-4">
        <h3 className="text-sm font-semibold text-[var(--foreground)] mb-3">Add Member</h3>
        {availableUsers.length === 0 ? (
          <p className="text-sm text-[var(--muted-foreground)]">All users are already members of this project.</p>
        ) : (
          <div className="space-y-3">
            <UserSelect
              users={availableUsers}
              selectedId={addUserId}
              onSelect={setAddUserId}
            />
            <div>
              <p className="text-xs text-[var(--muted-foreground)] mb-1.5">Assign roles:</p>
              <RoleMultiSelect allRoles={allRoles} selectedIds={addRoleIds} onChange={setAddRoleIds} />
            </div>
            <button
              onClick={handleAdd}
              disabled={!addUserId || adding}
              className="px-3 py-1.5 text-sm rounded bg-[var(--accent)] text-[var(--card)] hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {adding ? 'Adding…' : 'Add Member'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

