'use client';

import { useState, useEffect } from 'react';
import { usersApi } from '@/lib/api/users';
import Input from '@/components/ui/Input';

export default function JiraSettingsForm() {
  const [baseUrl, setBaseUrl] = useState('');
  const [token, setToken] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    usersApi.getMe().then((res) => {
      setHasToken(res.data.hasJiraToken);
      setBaseUrl(res.data.jiraBaseUrl ?? '');
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    const t = token.trim();
    const u = baseUrl.trim();

    if (!t && !hasToken) {
      setError('Personal Access Token is required.');
      return;
    }
    if (!u) {
      setError('JIRA Base URL is required.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      const res = await usersApi.updateJiraSettings({
        jiraBaseUrl: u || null,
        ...(t ? { jiraToken: t } : {}),
      });
      setHasToken(res.data.hasJiraToken);
      setBaseUrl(res.data.jiraBaseUrl ?? '');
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
      await usersApi.updateJiraSettings({ jiraToken: null, jiraBaseUrl: null });
      setHasToken(false);
      setBaseUrl('');
      setToken('');
      setSuccess(true);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to clear settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-[var(--muted-foreground)]">Loading…</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium text-[var(--foreground)]">JIRA</span>
        {hasToken ? (
          <span className="inline-flex items-center gap-1 text-xs text-[var(--success)] font-medium">
            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
            Connected
          </span>
        ) : (
          <span className="text-xs text-[var(--muted-foreground)]">Not configured</span>
        )}
      </div>

      <div className="space-y-3">
        <div className="space-y-1">
          <label className="text-xs font-medium text-[var(--foreground)]">
            JIRA Base URL
          </label>
          <Input
            type="url"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://your-org.atlassian.net"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-[var(--foreground)]">
            Personal Access Token
            {hasToken && <span className="font-normal text-[var(--muted-foreground)] ml-1">— leave blank to keep existing token</span>}
          </label>
          <Input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={hasToken ? '••••••••••••••••' : 'Paste your JIRA PAT here'}
            autoComplete="new-password"
          />
          <p className="text-xs text-[var(--muted-foreground)]">
            Generate a PAT in JIRA: Profile → Personal Access Tokens
          </p>
        </div>
      </div>

      {error && <p className="text-xs text-[var(--destructive)]">{error}</p>}
      {success && <p className="text-xs text-[var(--success)]">Settings saved.</p>}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 transition-colors"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        {hasToken && (
          <button
            type="button"
            onClick={handleClear}
            disabled={saving}
            className="rounded-lg px-4 py-2 text-sm text-[var(--destructive)] hover:bg-[var(--destructive)]/10 disabled:opacity-50 transition-colors"
          >
            Disconnect
          </button>
        )}
      </div>
    </div>
  );
}
