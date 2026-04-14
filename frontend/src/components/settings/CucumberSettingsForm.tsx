'use client';

import { useState, useEffect } from 'react';
import { usersApi } from '@/lib/api/users';

export default function CucumberSettingsForm() {
  const [accessToken, setAccessToken] = useState('');
  const [clientId, setClientId] = useState('');
  const [uid, setUid] = useState('');
  const [hasCredentials, setHasCredentials] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    usersApi.getMe().then((res) => {
      setHasCredentials(res.data.hasCucumberCredentials);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    const at = accessToken.trim();
    const cid = clientId.trim();
    const u = uid.trim();

    if (!at) {
      setError('Access Token is required.');
      return;
    }
    if (!cid) {
      setError('Client ID is required.');
      return;
    }
    if (!u) {
      setError('UID is required.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      const res = await usersApi.updateCucumberSettings({
        cucumberAccessToken: at,
        cucumberClientId: cid,
        cucumberUid: u,
      });
      setHasCredentials(res.data.hasCucumberCredentials);
      setAccessToken('');
      setClientId('');
      setUid('');
      setSuccess(true);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      await usersApi.updateCucumberSettings({ cucumberAccessToken: null, cucumberClientId: null, cucumberUid: null });
      setHasCredentials(false);
      setAccessToken('');
      setClientId('');
      setUid('');
      setSuccess(true);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to clear settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-gray-400 dark:text-gray-500">Loading…</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium text-gray-900 dark:text-gray-100">Cucumber Studio</span>
        {hasCredentials ? (
          <span className="inline-flex items-center gap-1 text-xs text-green-600 dark:text-green-400 font-medium">
            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
            Connected
          </span>
        ) : (
          <span className="text-xs text-gray-400 dark:text-gray-500">Not configured</span>
        )}
      </div>

      <div className="space-y-3">
        <div className="space-y-1">
          <label className="text-xs font-medium text-gray-600 dark:text-gray-400">
            Access Token
          </label>
          <input
            type="password"
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            placeholder={hasCredentials ? '••••••••••••••••' : 'Paste your Cucumber Studio access token here'}
            autoComplete="new-password"
            className="w-full rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:border-blue-400 focus:outline-none"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-gray-600 dark:text-gray-400">
            Client ID
          </label>
          <input
            type="text"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            placeholder={hasCredentials ? '••••••••' : 'Paste your Cucumber Studio client ID here'}
            autoComplete="off"
            className="w-full rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:border-blue-400 focus:outline-none"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-gray-600 dark:text-gray-400">
            UID
          </label>
          <input
            type="text"
            value={uid}
            onChange={(e) => setUid(e.target.value)}
            placeholder={hasCredentials ? '••••••••' : 'Paste your Cucumber Studio UID here'}
            autoComplete="off"
            className="w-full rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:border-blue-400 focus:outline-none"
          />
          <p className="text-xs text-gray-400 dark:text-gray-500">
            Find these credentials in your Cucumber Studio account settings
          </p>
        </div>
      </div>

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      {success && <p className="text-xs text-green-600 dark:text-green-400">Settings saved.</p>}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        {hasCredentials && (
          <button
            type="button"
            onClick={handleClear}
            disabled={saving}
            className="rounded-lg px-4 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50 transition-colors"
          >
            Disconnect
          </button>
        )}
      </div>
    </div>
  );
}
