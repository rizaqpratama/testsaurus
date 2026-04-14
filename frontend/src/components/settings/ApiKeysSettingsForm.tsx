'use client';

import { useState, useEffect } from 'react';
import { usersApi, type ApiKey } from '@/lib/api/users';
import CreateApiKeyModal from './CreateApiKeyModal';

export default function ApiKeysSettingsForm() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [revokingId, setRevokingId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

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

  const handleRevoke = async (id: number) => {
    if (!confirm('Revoke this API key? This cannot be undone.')) return;
    setRevokingId(id);
    try {
      await usersApi.revokeApiKey(id);
      setKeys((prev) => prev.filter((k) => k.id !== id));
    } catch {
      alert('Failed to revoke API key.');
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
    // Store plain key temporarily for copy — cleared when user navigates away
    sessionStorage.setItem(`apikey_new_${newKey.id}`, plainKey);
    handleCopy(plainKey, newKey.id);
  };

  if (loading) {
    return <p className="text-sm text-gray-400 dark:text-gray-500">Loading…</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-gray-900 dark:text-gray-100">API Keys</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            For CI/CD, automation scripts, and machine-to-machine access
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
        >
          Create Key
        </button>
      </div>

      {keys.length === 0 ? (
        <p className="text-sm text-gray-400 dark:text-gray-500">No API keys yet.</p>
      ) : (
        <div className="space-y-2">
          {keys.map((key) => {
            const newPlainKey = typeof window !== 'undefined' ? sessionStorage.getItem(`apikey_new_${key.id}`) : null;
            return (
              <div
                key={key.id}
                className="flex items-center justify-between rounded-lg border border-gray-200 dark:border-gray-700 p-3"
              >
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <code className="text-sm font-mono text-gray-800 dark:text-gray-200 truncate">
                      {key.keyPrefix}&hellip;
                    </code>
                    <span className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                      {key.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400 flex-wrap">
                    <span className="inline-flex gap-1">
                      {key.scopes.slice(0, 3).map((s) => (
                        <span
                          key={s}
                          className="rounded bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 font-medium"
                        >
                          {s.replace(/_/g, ' ')}
                        </span>
                      ))}
                      {key.scopes.length > 3 && (
                        <span>+{key.scopes.length - 3} more</span>
                      )}
                    </span>
                    {key.lastUsedAt && (
                      <span>Last used {new Date(key.lastUsedAt).toLocaleDateString()}</span>
                    )}
                    {key.expiresAt && (
                      <span className="text-amber-600 dark:text-amber-400">
                        Expires {new Date(key.expiresAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 ml-4">
                  {newPlainKey && (
                    <button
                      type="button"
                      onClick={() => handleCopy(newPlainKey, key.id)}
                      className="rounded-lg px-3 py-1.5 text-xs text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                    >
                      {copiedId === key.id ? 'Copied!' : 'Copy key'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRevoke(key.id)}
                    disabled={revokingId === key.id}
                    className="rounded-lg px-3 py-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50 transition-colors"
                  >
                    {revokingId === key.id ? 'Revoking…' : 'Revoke'}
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
    </div>
  );
}
