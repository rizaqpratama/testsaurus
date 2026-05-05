'use client';

import { useState, useEffect } from 'react';
import { usersApi } from '@/lib/api/users';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';

const INPUT_CLASS =
  'h-[44px] border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] focus-visible:border-[var(--hairline-strong)] focus-visible:ring-0';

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
    return <p className="text-[var(--body-sm)] text-[var(--muted)]">Loading...</p>;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <span className="text-[var(--title-md)] font-semibold text-[var(--ink)]">Confluence</span>
        {hasToken ? (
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
            Confluence Base URL
          </label>
          <Input
            className={INPUT_CLASS}
            type="url"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://your-org.atlassian.net"
          />
        </div>

        <div className="space-y-1">
          <label className="mb-1 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]">
            Atlassian Account Email
          </label>
          <Input
            className={INPUT_CLASS}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
          />
          <p className="text-[var(--caption)] text-[var(--muted)]">
            The email you use to log in to Atlassian / Confluence Cloud
          </p>
        </div>

        <div className="space-y-1">
          <label className="mb-1 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]">
            API Token
            {hasToken && <span className="ml-1 font-normal text-[var(--muted)]">- leave blank to keep existing token</span>}
          </label>
          <Input
            className={INPUT_CLASS}
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={hasToken ? '****************' : 'Paste your Atlassian API token here'}
            autoComplete="new-password"
          />
          <p className="text-[var(--caption)] text-[var(--muted)]">
            Generate an API token at id.atlassian.com - Security - API tokens
          </p>
        </div>
      </div>

      {error && <p className="text-[var(--caption)] text-[var(--semantic-error)]">{error}</p>}
      {success && <p className="text-[var(--caption)] text-[var(--semantic-success)]">Settings saved.</p>}

      <div className="flex items-center gap-2">
        <Button type="button" variant="cta" size="sm" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving...' : 'Save'}
        </Button>
        {hasToken && (
          <Button type="button" variant="secondary" size="sm" onClick={handleClear} disabled={saving}>
            Disconnect
          </Button>
        )}
      </div>
    </div>
  );
}
