'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { usersApi } from '@/lib/api/users';
import type { AppUser } from '@/lib/api/users';
import { useAppStore } from '@/store';

function Avatar({ name }: { name: string }) {
  return (
    <div className="w-8 h-8 rounded-full bg-[var(--surface-strong)] text-[var(--ink)] flex items-center justify-center text-sm font-medium shrink-0">
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

export default function AdminUsersPage() {
  const router = useRouter();
  const { currentUser, userReady } = useAppStore();
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isSuperAdmin = currentUser?.isSuperAdmin ?? false;

  useEffect(() => {
    if (!userReady) return;
    if (!isSuperAdmin) {
      router.replace('/');
      return;
    }
    usersApi.listUsers()
      .then((r) => setUsers(r.data))
      .finally(() => setLoading(false));
  }, [isSuperAdmin, router, userReady]);

  async function toggleSuperAdmin(user: AppUser) {
    try {
      const res = await usersApi.updateSuperAdmin(user.id, !user.isSuperAdmin);
      setUsers((prev) => prev.map((u) => u.id === user.id ? res.data : u));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update user');
    }
  }

  if (loading) {
    return <div className="p-8 text-[var(--muted-foreground)]">Loading…</div>;
  }

  return (
    <div className="max-w-6xl mx-auto p-8">
      <h1 className="text-xl font-semibold text-[var(--foreground)] mb-6">Users</h1>

      {error && (
        <div className="mb-4 px-3 py-2 rounded bg-[var(--destructive)]/10 text-[var(--destructive)] text-sm">
          {error}
        </div>
      )}

      <div className="border border-[var(--border)] rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[var(--surface-100)] border-b border-[var(--border)]">
            <tr>
              <th className="px-4 py-2 text-left text-[13px] font-semibold text-[var(--ink)]">User</th>
              <th className="px-4 py-2 text-left text-[13px] font-semibold text-[var(--ink)]">Role</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {users.map((u) => (
              <tr key={u.id} className="bg-[var(--surface-card)]">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={u.name} />
                    <div>
                      <div className="font-medium text-[var(--foreground)]">{u.name}</div>
                      <div className="text-[13px] text-[var(--muted-foreground)]">{u.email}</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  {u.isSuperAdmin ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[13px] font-medium bg-[var(--accent)]/10 text-[var(--accent)]">
                      Super Admin
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[13px] font-medium bg-[var(--surface-strong)] text-[var(--muted)]">
                      User
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  {u.id !== currentUser?.id && (
                    <button
                      onClick={() => toggleSuperAdmin(u)}
                      className="text-[13px] text-[var(--accent)] hover:underline"
                    >
                      {u.isSuperAdmin ? 'Remove super admin' : 'Make super admin'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
