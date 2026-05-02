'use client';

import { useState, useEffect } from 'react';
import { usersApi } from '@/lib/api/users';
import Input from '@/components/ui/Input';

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
    return <p className="text-sm text-[var(--muted-foreground)]">Loading…</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium text-[var(--foreground)]">Cucumber Studio</span>
        {hasCredentials ? (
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
            Access Token
          </label>
          <Input
            type="password"
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            placeholder={hasCredentials ? '••••••••••••••••' : 'Paste your Cucumber Studio access token here'}
            autoComplete="new-password"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-[var(--foreground)]">
            Client ID
          </label>
          <Input
            type="text"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            placeholder={hasCredentials ? '••••••••' : 'Paste your Cucumber Studio client ID here'}
            autoComplete="off"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-[var(--foreground)]">
            UID
          </label>
          <Input
            type="text"
            value={uid}
            onChange={(e) => setUid(e.target.value)}
            placeholder={hasCredentials ? '••••••••' : 'Paste your Cucumber Studio UID here'}
            autoComplete="off"
          />
          <p className="text-xs text-[var(--muted-foreground)]">
            Find these credentials in your Cucumber Studio account settings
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
        {hasCredentials && (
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
