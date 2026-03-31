'use client';

import { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import { usersApi } from '@/lib/api/users';
import { rolesApi } from '@/lib/api/roles';
import type { AppUser, ProjectMember, ProjectRole } from '@/lib/api/users';
import { useAppStore } from '@/store';

function RoleBadges({ roles }: { roles: ProjectRole[] }) {
  if (roles.length === 0) {
    return <span className="text-xs text-gray-400">No roles</span>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {roles.map((r) => (
        <span key={r.id} className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
          {r.name}
        </span>
      ))}
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <div className="w-8 h-8 rounded-full bg-brand-100 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400 flex items-center justify-center text-sm font-semibold shrink-0">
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
                ? 'bg-brand-600 text-white border-brand-600 dark:bg-brand-500 dark:border-brand-500'
                : 'border-gray-300 text-gray-600 dark:border-gray-600 dark:text-gray-400 hover:border-brand-400 dark:hover:border-brand-500'
            }`}
          >
            {r.name}
          </button>
        );
      })}
    </div>
  );
}

export default function MembersPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);
  const projectId = Number(projectIdStr);
  const router = useRouter();
  const { currentUser, userReady } = useAppStore();

  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [allUsers, setAllUsers] = useState<AppUser[]>([]);
  const [allRoles, setAllRoles] = useState<ProjectRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [addUserId, setAddUserId] = useState<number | ''>('');
  const [addRoleIds, setAddRoleIds] = useState<number[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // editingRoles: map of member userId -> selected roleIds (while editing)
  const [editingRoles, setEditingRoles] = useState<Record<number, number[]>>({});

  const isSuperAdmin = currentUser?.isSuperAdmin ?? false;

  useEffect(() => {
    if (!userReady) return;
    if (!isSuperAdmin) {
      router.replace(`/projects/${projectId}`);
      return;
    }
    Promise.all([
      usersApi.getProjectMembers(projectId),
      usersApi.listUsers(),
      rolesApi.list(),
    ]).then(([membersRes, usersRes, rolesRes]) => {
      setMembers(membersRes.data);
      setAllUsers(usersRes.data);
      setAllRoles(rolesRes.data);
    }).finally(() => setLoading(false));
  }, [projectId, isSuperAdmin, router, userReady]);

  const memberUserIds = new Set(members.map((m) => m.userId));
  const availableUsers = allUsers.filter((u) => !memberUserIds.has(u.id));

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
      setMembers((prev) => prev.map((m) => m.userId === userId ? res.data : m));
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

  if (loading) {
    return <div className="p-8 text-gray-400">Loading…</div>;
  }

  return (
    <div className="max-w-2xl mx-auto p-8">
      <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-6">Project Members</h1>

      {error && (
        <div className="mb-4 px-3 py-2 rounded bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm">
          {error}
        </div>
      )}

      {/* Member list */}
      <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden mb-8">
        {members.length === 0 ? (
          <p className="px-4 py-6 text-sm text-gray-400 text-center">No members yet</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
              <tr>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">User</th>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">Roles</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {members.map((m) => {
                const isEditing = m.userId in editingRoles;
                return (
                  <tr key={m.id} className="bg-white dark:bg-gray-900">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={m.user.name} />
                        <div>
                          <div className="font-medium text-gray-900 dark:text-gray-100">{m.user.name}</div>
                          <div className="text-xs text-gray-400">{m.user.email}</div>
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
                              className="text-xs px-2 py-0.5 rounded bg-brand-600 text-white hover:bg-brand-700"
                            >
                              Save
                            </button>
                            <button
                              onClick={() => setEditingRoles((prev) => { const n = { ...prev }; delete n[m.userId]; return n; })}
                              className="text-xs px-2 py-0.5 rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800"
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
                        className="p-1 rounded text-gray-400 hover:text-red-500 transition-colors"
                        title="Remove member"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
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

      {/* Add member */}
      <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-4">
        <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Add Member</h2>
        {availableUsers.length === 0 ? (
          <p className="text-sm text-gray-400">All users are already members of this project.</p>
        ) : (
          <div className="space-y-3">
            <select
              value={addUserId}
              onChange={(e) => setAddUserId(e.target.value ? Number(e.target.value) : '')}
              className="w-full text-sm border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300"
            >
              <option value="">Select user…</option>
              {availableUsers.map((u) => (
                <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
              ))}
            </select>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-1.5">Assign roles:</p>
              <RoleMultiSelect allRoles={allRoles} selectedIds={addRoleIds} onChange={setAddRoleIds} />
            </div>
            <button
              onClick={handleAdd}
              disabled={!addUserId || adding}
              className="px-3 py-1.5 text-sm rounded bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {adding ? 'Adding…' : 'Add Member'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
