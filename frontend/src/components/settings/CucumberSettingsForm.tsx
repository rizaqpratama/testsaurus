'use client';

import { useState, useEffect } from 'react';
import { usersApi } from '@/lib/api/users';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';

const INPUT_CLASS =
  'h-[44px] border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] focus-visible:border-[var(--hairline-strong)] focus-visible:ring-0';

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
    return <p className="text-[var(--body-sm)] text-[var(--muted)]">Loading...</p>;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <span className="text-[var(--title-md)] font-semibold text-[var(--ink)]">Cucumber Studio</span>
        {hasCredentials ? (
          <span className="inline-flex items-center gap-1 text-[var(--caption)] font-medium text-[var(--semantic-success)]">
            <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
            Connected
          </span>
        ) : (
          <span className="text-[var(--caption)] text-[var(--muted)]">Not configured</span>
        )}
      </div>

      <div className="space-y-4">
        <div className="space-y-1">
          <label className="mb-1 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]">
            Access Token
          </label>
          <Input
            className={INPUT_CLASS}
            type="password"
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            placeholder={hasCredentials ? '****************' : 'Paste your Cucumber Studio access token here'}
            autoComplete="new-password"
          />
        </div>

        <div className="space-y-1">
          <label className="mb-1 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]">
            Client ID
          </label>
          <Input
            className={INPUT_CLASS}
            type="text"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            placeholder={hasCredentials ? '********' : 'Paste your Cucumber Studio client ID here'}
            autoComplete="off"
          />
        </div>

        <div className="space-y-1">
          <label className="mb-1 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]">
            UID
          </label>
          <Input
            className={INPUT_CLASS}
            type="text"
            value={uid}
            onChange={(e) => setUid(e.target.value)}
            placeholder={hasCredentials ? '********' : 'Paste your Cucumber Studio UID here'}
            autoComplete="off"
          />
          <p className="text-[var(--caption)] text-[var(--muted)]">
            Find these credentials in your Cucumber Studio account settings.
          </p>
        </div>
      </div>

      {error && <p className="text-[var(--caption)] text-[var(--semantic-error)]">{error}</p>}
      {success && <p className="text-[var(--caption)] text-[var(--semantic-success)]">Settings saved.</p>}

      <div className="flex items-center gap-2">
        <Button type="button" variant="cta" size="sm" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving...' : 'Save'}
        </Button>
        {hasCredentials && (
          <Button type="button" variant="secondary" size="sm" onClick={handleClear} disabled={saving}>
            Disconnect
          </Button>
        )}
      </div>
    </div>
  );
}
