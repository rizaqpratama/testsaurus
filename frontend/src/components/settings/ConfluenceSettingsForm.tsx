'use client';

import { useState, useEffect } from 'react';
import { usersApi } from '@/lib/api/users';

export default function ConfluenceSettingsForm() {
  const [baseUrl, setBaseUrl] = useState('');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    usersApi.getMe().then((res) => {
      setHasToken(res.data.hasConfluenceToken);
      setBaseUrl(res.data.confluenceBaseUrl ?? '');
      setEmail(res.data.confluenceEmail ?? '');
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    const t = token.trim();
    const u = baseUrl.trim();
    const e = email.trim();

    if (!t && !hasToken) {
      setError('API Token is required.');
      return;
    }
    if (!u) {
      setError('Confluence Base URL is required.');
      return;
    }
    if (!e) {
      setError('Atlassian account email is required.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      const res = await usersApi.updateConfluenceSettings({
        confluenceBaseUrl: u || null,
        confluenceEmail: e || null,
        ...(t ? { confluenceToken: t } : {}),
      });
      setHasToken(res.data.hasConfluenceToken);
      setBaseUrl(res.data.confluenceBaseUrl ?? '');
      setEmail(res.data.confluenceEmail ?? '');
      setToken('');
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
      await usersApi.updateConfluenceSettings({ confluenceToken: null, confluenceBaseUrl: null, confluenceEmail: null });
      setHasToken(false);
      setBaseUrl('');
      setEmail('');
      setToken('');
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
        <span className="text-sm font-medium text-gray-900 dark:text-gray-100">Confluence</span>
        {hasToken ? (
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
            Confluence Base URL
          </label>
          <input
            type="url"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://your-org.atlassian.net"
            className="w-full rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:border-blue-400 focus:outline-none"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-gray-600 dark:text-gray-400">
            Atlassian Account Email
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="w-full rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:border-blue-400 focus:outline-none"
          />
          <p className="text-xs text-gray-400 dark:text-gray-500">
            The email you use to log in to Atlassian / Confluence Cloud
          </p>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-gray-600 dark:text-gray-400">
            API Token
            {hasToken && <span className="font-normal text-gray-400 dark:text-gray-500 ml-1">— leave blank to keep existing token</span>}
          </label>
          <input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={hasToken ? '••••••••••••••••' : 'Paste your Atlassian API token here'}
            autoComplete="new-password"
            className="w-full rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:border-blue-400 focus:outline-none"
          />
          <p className="text-xs text-gray-400 dark:text-gray-500">
            Generate an API token at id.atlassian.com → Security → API tokens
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
        {hasToken && (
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
