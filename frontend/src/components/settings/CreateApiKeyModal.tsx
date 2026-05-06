'use client';

import { useState } from 'react';
import Modal from '@/components/ui/Modal';
import { usersApi } from '@/lib/api/users';
import type { ApiKey } from '@/lib/api/users';

const AVAILABLE_SCOPES = [
  { value: 'READ_TEST_CASES', label: 'Read Test Cases' },
  { value: 'WRITE_TEST_CASES', label: 'Write Test Cases' },
  { value: 'DELETE_TEST_CASES', label: 'Delete Test Cases' },
  { value: 'READ_TEST_RUNS', label: 'Read Test Runs' },
  { value: 'WRITE_TEST_RUNS', label: 'Write Test Runs' },
  { value: 'EXECUTE_TEST_RUNS', label: 'Execute Test Runs' },
  { value: 'READ_TAGS', label: 'Read Tags' },
  { value: 'WRITE_TAGS', label: 'Write Tags' },
];

const DEFAULT_SCOPES = ['WRITE_TEST_CASES', 'READ_TEST_RUNS'];

interface Props {
  onClose: () => void;
  onCreated: (key: ApiKey, plainKey: string) => void;
}

export default function CreateApiKeyModal({ onClose, onCreated }: Props) {
  const [name, setName] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<string[]>(DEFAULT_SCOPES);
  const [expiresInDays, setExpiresInDays] = useState<string>('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    if (!selectedScopes.length) {
      setError('At least one scope is required.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await usersApi.createApiKey({
        name: name.trim(),
        scopes: selectedScopes as any[],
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
            className="w-full rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:border-blue-400 focus:outline-none"
          />
        </div>

        <div>
          <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)] block mb-2">
            Scopes
          </label>
          <div className="flex flex-wrap gap-2">
            {AVAILABLE_SCOPES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => toggleScope(value)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  selectedScopes.includes(value)
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-1.5">
            Default scopes (Write Test Cases + Read Test Runs) are suitable for most CI pipelines.
          </p>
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
            className="w-full rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:border-blue-400 focus:outline-none"
          />
        </div>

        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={creating}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {creating ? 'Creating…' : 'Create Key'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
