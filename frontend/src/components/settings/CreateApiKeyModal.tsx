'use client';

import { useEffect, useState } from 'react';
import Modal from '@/components/ui/Modal';
import { usersApi } from '@/lib/api/users';
import type { ApiKey } from '@/lib/api/users';
import { ALL_SCOPES, SCOPE_GROUPS } from '@/lib/scopes';
import { useAppStore } from '@/store';

type ScopeMode = 'user' | 'custom';

function scopeToLabel(scope: string): string {
  return scope
    .split('_')
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ');
}

interface Props {
  onClose: () => void;
  onCreated: (key: ApiKey, plainKey: string) => void;
}

export default function CreateApiKeyModal({ onClose, onCreated }: Props) {
  const isSuperAdmin = useAppStore((s) => s.currentUser?.isSuperAdmin ?? false);

  const [name, setName] = useState('');
  const [scopeMode, setScopeMode] = useState<ScopeMode>('user');
  const [selectedScopes, setSelectedScopes] = useState<string[]>([]);
  const [expiresInDays, setExpiresInDays] = useState<string>('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [loadingScopes, setLoadingScopes] = useState(true);
  const [availableScopes, setAvailableScopes] = useState<string[]>([]);

  useEffect(() => {
    if (isSuperAdmin) {
      setAvailableScopes([...ALL_SCOPES]);
      setLoadingScopes(false);
      return;
    }
    usersApi
      .getMyEffectiveScopes()
      .then((r) => setAvailableScopes(r.data))
      .catch(() => setAvailableScopes([]))
      .finally(() => setLoadingScopes(false));
  }, [isSuperAdmin]);

  const filteredGroups = SCOPE_GROUPS.map((group) => ({
    ...group,
    scopes: group.scopes.filter((s) => availableScopes.includes(s)),
  })).filter((group) => group.scopes.length > 0);

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }

    const scopesToSend = scopeMode === 'user' ? availableScopes : selectedScopes;
    if (!scopesToSend.length) {
      setError('At least one scope is required.');
      return;
    }

    setCreating(true);
    setError(null);
    try {
      const res = await usersApi.createApiKey({
        name: name.trim(),
        scopes: scopesToSend,
        expiresInDays: expiresInDays ? parseInt(expiresInDays, 10) : undefined,
      });
      onCreated(res.data.key, res.data.plainKey);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to create API key.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Create API Key" size="md">
      <div className="flex flex-col gap-5 mt-2">
        <div>
          <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)] block mb-1">
            Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. GitHub Actions CI"
            className="w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface)] px-3 py-2 text-[var(--body-sm)] text-[var(--ink)] outline-none transition-colors focus:border-[var(--primary)]"
          />
        </div>

        <div>
          <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)] block mb-2">
            Scopes
          </label>

          {loadingScopes ? (
            <div className="flex items-center gap-2 py-3 text-[var(--muted)] text-[var(--body-sm)]">
              <div className="size-4 animate-spin rounded-full border-2 border-[var(--hairline)] border-t-[var(--primary)]" />
              Loading scopes…
            </div>
          ) : availableScopes.length === 0 ? (
            <p className="py-3 text-[var(--body-sm)] text-[var(--muted)]">
              No scopes available. Contact your admin.
            </p>
          ) : (
            <>
              <div className="flex gap-2 mb-3">
                <button
                  type="button"
                  onClick={() => setScopeMode('user')}
                  className={`rounded-[var(--rounded-md)] border px-3 py-1.5 text-[var(--body-sm)] font-medium transition-colors ${
                    scopeMode === 'user'
                      ? 'border-[var(--primary)] bg-[var(--primary)]/12 text-[var(--primary)]'
                      : 'border-[var(--hairline)] bg-[var(--surface-2)] text-[var(--muted)] hover:bg-[var(--surface-strong)]'
                  }`}
                >
                  Same as my scopes
                </button>
                <button
                  type="button"
                  onClick={() => setScopeMode('custom')}
                  className={`rounded-[var(--rounded-md)] border px-3 py-1.5 text-[var(--body-sm)] font-medium transition-colors ${
                    scopeMode === 'custom'
                      ? 'border-[var(--primary)] bg-[var(--primary)]/12 text-[var(--primary)]'
                      : 'border-[var(--hairline)] bg-[var(--surface-2)] text-[var(--muted)] hover:bg-[var(--surface-strong)]'
                  }`}
                >
                  Custom scopes
                </button>
              </div>

              {scopeMode === 'user' && (
                <p className="text-[var(--body-sm)] text-[var(--muted)]">
                  Key will have all {availableScopes.length} scopes you currently hold.
                </p>
              )}

              {scopeMode === 'custom' && (
                <div className="flex flex-col gap-3">
                  {filteredGroups.map((group) => (
                    <div key={group.label}>
                      <p className="text-[var(--caption)] font-medium text-[var(--muted)] mb-1.5">
                        {group.label}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {group.scopes.map((scope) => (
                          <button
                            key={scope}
                            type="button"
                            onClick={() => toggleScope(scope)}
                            className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-medium transition-colors ${
                              selectedScopes.includes(scope)
                                ? 'border-[var(--primary)] bg-[var(--primary)]/12 text-[var(--primary)]'
                                : 'border-[var(--hairline)] bg-[var(--surface-2)] text-[var(--muted)] hover:bg-[var(--surface-strong)]'
                            }`}
                          >
                            {scopeToLabel(scope)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                  {selectedScopes.length > 0 && (
                    <p className="text-[var(--caption)] text-[var(--muted)]">
                      {selectedScopes.length} scope{selectedScopes.length !== 1 ? 's' : ''} selected
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div>
          <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)] block mb-1">
            Expires in (days)
          </label>
          <input
            type="number"
            value={expiresInDays}
            onChange={(e) => setExpiresInDays(e.target.value)}
            placeholder="Leave empty for no expiration"
            min="1"
            className="w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface)] px-3 py-2 text-[var(--body-sm)] text-[var(--ink)] outline-none transition-colors focus:border-[var(--primary)]"
          />
        </div>

        {error && (
          <p className="rounded-[var(--rounded-sm)] bg-[var(--destructive)]/10 px-2 py-1 text-[var(--caption)] text-[var(--destructive)]">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-[var(--rounded-md)] px-4 py-2 text-[var(--body-sm)] text-[var(--muted)] transition-colors hover:bg-[var(--surface-2)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={creating || loadingScopes}
            className="rounded-[var(--rounded-md)] bg-[var(--primary)] px-4 py-2 text-[var(--body-sm)] font-medium text-[var(--surface)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {creating ? 'Creating…' : 'Create Key'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
