'use client';

import { useState, useEffect } from 'react';
import { usersApi } from '@/lib/api/users';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';

const INPUT_CLASS =
  'h-[44px] border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] focus-visible:border-[var(--hairline-strong)] focus-visible:ring-0';

export default function GithubSettingsForm() {
  const [token, setToken] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    usersApi.getMe().then((res) => {
      setHasToken(res.data.hasGithubToken);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    const t = token.trim();
    if (!t && !hasToken) {
      setError('Personal Access Token is required.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      const res = await usersApi.updateGithubSettings(t ? { githubToken: t } : {});
      setHasToken(res.data.hasGithubToken);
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
      await usersApi.updateGithubSettings({ githubToken: null });
      setHasToken(false);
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
        <span className="text-[var(--title-md)] font-semibold text-[var(--ink)]">GitHub</span>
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

      <div className="space-y-1">
        <label className="mb-1 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Personal Access Token
          {hasToken && <span className="ml-1 font-normal text-[var(--muted)]">- leave blank to keep existing token</span>}
        </label>
        <Input
          className={INPUT_CLASS}
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={hasToken ? '****************' : 'Paste a classic or fine-grained GitHub PAT here'}
          autoComplete="new-password"
        />
        <div className="space-y-2 text-[var(--caption)] text-[var(--muted)]">
          <p>
            Used to list repositories and workflows in project settings and to dispatch automated test runs.
            Either token type works — use the minimum scopes below.
          </p>
          <ul className="list-disc space-y-1.5 pl-4">
            <li>
              <span className="font-semibold text-[var(--ink)]">Classic token:</span>{' '}
              enable the <span className="font-mono text-[var(--ink)]">repo</span> scope
              {' '}and, when the project GitHub owner is an organization,{' '}
              <span className="font-mono text-[var(--ink)]">read:org</span>.{' '}
              The <span className="font-mono text-[var(--ink)]">workflow</span> scope is not required unless the token will modify workflow files.
              {' '}If the org uses SSO, authorize the token under Configure SSO on GitHub.
            </li>
            <li>
              <span className="font-semibold text-[var(--ink)]">Fine-grained token:</span>{' '}
              set the resource owner to your user or organization, grant access to the target repositories, then enable{' '}
              <span className="font-semibold text-[var(--ink)]">Metadata: Read</span>,{' '}
              <span className="font-semibold text-[var(--ink)]">Contents: Read</span>,{' '}
              <span className="font-semibold text-[var(--ink)]">Actions: Read and write</span>, and{' '}
              <span className="font-semibold text-[var(--ink)]">Checks: Read and write</span>.
              Organization access may require admin approval before the token can be used.
            </li>
          </ul>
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
