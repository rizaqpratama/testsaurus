'use client';

import { useState, useEffect } from 'react';
import { usersApi, type ApiKey } from '@/lib/api/users';
import CreateApiKeyModal from './CreateApiKeyModal';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';

const formatScopeLabel = (scope: string) =>
  scope
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

export default function ApiKeysSettingsForm() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [revokingId, setRevokingId] = useState<number | null>(null);
  const [pendingRevokeId, setPendingRevokeId] = useState<number | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [newPlainKeys, setNewPlainKeys] = useState<Record<number, string>>({});

  const loadKeys = () => {
    setLoading(true);
    usersApi
      .listApiKeys()
      .then((res) => setKeys(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadKeys();
  }, []);

  const requestRevoke = (id: number) => {
    setPendingRevokeId(id);
    setRevokeError(null);
  };

  const handleRevokeConfirm = async () => {
    if (!pendingRevokeId) return;
    setRevokingId(pendingRevokeId);
    setRevokeError(null);
    try {
      await usersApi.revokeApiKey(pendingRevokeId);
      setKeys((prev) => prev.filter((k) => k.id !== pendingRevokeId));
      setPendingRevokeId(null);
    } catch {
      setRevokeError('Failed to revoke API key.');
    } finally {
      setRevokingId(null);
    }
  };

  const handleCopy = (plainKey: string, id: number) => {
    navigator.clipboard.writeText(plainKey).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  };

  const handleCreated = (newKey: ApiKey, plainKey: string) => {
    setKeys((prev) => [newKey, ...prev]);
    setShowCreate(false);
    setNewPlainKeys((prev) => ({ ...prev, [newKey.id]: plainKey }));
    handleCopy(plainKey, newKey.id);
  };

  if (loading) {
    return <p className="text-[var(--body-sm)] text-[var(--muted)]">Loading...</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[var(--title-md)] font-semibold text-[var(--ink)]">API Keys</p>
          <p className="mt-0.5 text-[var(--caption)] text-[var(--muted)]">
            For CI/CD, automation scripts, and machine-to-machine access
          </p>
          <p className="mt-2 rounded-[var(--rounded-sm)] bg-[var(--destructive)]/10 px-2.5 py-1.5 text-[11px] text-[var(--destructive)]">
            API keys are only shown once right after creation. If you lose a key, create a new one.
          </p>
        </div>
        <Button type="button" variant="cta" size="sm" onClick={() => setShowCreate(true)}>
          Create Key
        </Button>
      </div>

      {keys.length === 0 ? (
        <p className="text-[var(--body-sm)] text-[var(--muted)]">No API keys yet.</p>
      ) : (
        <div className="space-y-2">
          {keys.map((key) => {
            const newPlainKey = newPlainKeys[key.id];
            return (
              <div
                key={key.id}
                className="flex items-center justify-between rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] p-3"
              >
                <div className="min-w-0 flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <code className="truncate font-mono text-[var(--body-sm)] text-[var(--ink)]">
                      {key.keyPrefix}&hellip;
                    </code>
                    <span className="truncate text-[var(--body-sm)] font-medium text-[var(--ink)]">
                      {key.name}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[var(--caption)] text-[var(--muted)]">
                    <span className="inline-flex flex-wrap gap-1.5">
                      {key.scopes.slice(0, 3).map((s) => (
                        <span
                          key={s}
                          className="inline-flex items-center rounded-full border border-[var(--hairline)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink)]"
                        >
                          {formatScopeLabel(s)}
                        </span>
                      ))}
                      {key.scopes.length > 3 && (
                        <span className="inline-flex items-center rounded-full border border-[var(--hairline)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                          +{key.scopes.length - 3} more
                        </span>
                      )}
                    </span>
                    {key.lastUsedAt && (
                      <span className="text-[11px]">Last used {new Date(key.lastUsedAt).toLocaleDateString()}</span>
                    )}
                    {key.expiresAt && (
                      <span className="text-[var(--semantic-error)]">
                        Expires {new Date(key.expiresAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </div>

                <div className="ml-4 flex shrink-0 items-center gap-2">
                  {newPlainKey && (
                    <button
                      type="button"
                      onClick={() => handleCopy(newPlainKey, key.id)}
                      className="rounded-[var(--rounded-sm)] px-3 py-1.5 text-[var(--caption)] text-[var(--primary)] transition-colors hover:bg-[var(--primary)]/10"
                    >
                      {copiedId === key.id ? 'Copied!' : 'Copy key'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => requestRevoke(key.id)}
                    disabled={revokingId === key.id}
                    className="rounded-[var(--rounded-sm)] px-2 py-1 text-[11px] text-[var(--semantic-error)] transition-colors hover:bg-[var(--semantic-error)]/10 disabled:opacity-50"
                  >
                    {revokingId === key.id ? 'Revoking...' : 'Revoke'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showCreate && (
        <CreateApiKeyModal
          onClose={() => setShowCreate(false)}
          onCreated={handleCreated}
        />
      )}

      <ConfirmDialog
        open={pendingRevokeId !== null}
        title="Revoke API key"
        description="Revoke this API key? This cannot be undone."
        confirmLabel="Revoke"
        confirmVariant="destructive"
        loading={revokingId === pendingRevokeId}
        onConfirm={() => void handleRevokeConfirm()}
        onCancel={() => setPendingRevokeId(null)}
      />

      <Dialog open={!!revokeError} onOpenChange={(open) => { if (!open) setRevokeError(null); }}>
        <DialogContent className="sm:max-w-sm" showCloseButton>
          <DialogHeader>
            <DialogTitle>Revoke failed</DialogTitle>
            <DialogDescription>{revokeError ?? ''}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="secondary" size="sm" onClick={() => setRevokeError(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
