'use client';

import { useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { projectsApi } from '@/lib/api/projects';
import type { Project } from '@/types';

const INPUT_CLASS =
  'h-[44px] border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] focus-visible:border-[var(--hairline-strong)] focus-visible:ring-0';

function parseGithubOwner(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    if (/github\.com$/i.test(url.hostname)) {
      const owner = url.pathname.replace(/^\//, '').split('/')[0];
      if (owner) return owner;
    }
  } catch {
    // not a URL — treat as plain owner name
  }
  return trimmed;
}

export default function ProjectGithubSettings({ projectId }: { projectId: number }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [repoOwner, setRepoOwner] = useState('');

  useEffect(() => {
    projectsApi
      .get(projectId)
      .then((res) => {
        setProject(res.data);
        setRepoOwner(res.data.githubRepoOwner ?? '');
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to load project.'))
      .finally(() => setLoading(false));
  }, [projectId]);

  async function handleSave() {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const parsed = parseGithubOwner(repoOwner);
      const res = await projectsApi.update(projectId, { githubRepoOwner: parsed || null });
      setProject(res.data);
      setRepoOwner(res.data.githubRepoOwner ?? '');
      setSuccess('GitHub settings saved.');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save GitHub settings.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="p-8 text-[var(--body)]">Loading...</div>;

  const isConnected = !!project?.githubRepoOwner;

  return (
    <div className="space-y-8">
      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">
            GitHub
          </h2>
          {isConnected ? (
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
        <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
          Set the GitHub organisation or user account that owns the repositories used by this project's workflows.
        </p>

        {error && (
          <div aria-live="polite" className="mb-4 mt-4 rounded-[var(--rounded-md)] border border-[var(--destructive)]/25 bg-[var(--destructive)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--destructive)]">
            {error}
          </div>
        )}
        {success && (
          <div aria-live="polite" className="mb-4 mt-4 rounded-[var(--rounded-md)] border border-[var(--semantic-success)]/25 bg-[var(--semantic-success)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--semantic-success)]">
            {success}
          </div>
        )}

        <div className="mt-6 space-y-4">
          <div className="space-y-1">
            <label className="mb-1 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Organisation / Owner
            </label>
            <Input
              className={INPUT_CLASS}
              type="text"
              value={repoOwner}
              onChange={(e) => setRepoOwner(e.target.value)}
              placeholder="e.g. https://github.com/my-org or my-org"
            />
            <p className="text-[var(--caption)] text-[var(--muted)]">
              Paste a full GitHub URL (e.g. <code>https://github.com/my-org</code>) or just the owner name. Individual repository names are configured per-workflow under <strong>Plans and Workflows</strong>.
            </p>
          </div>

          <p className="text-[var(--body-sm)] text-[var(--muted)]">
            Make sure your GitHub Personal Access Token is saved in{' '}
            <a href="/settings/integrations" className="underline hover:text-[var(--ink)]">
              Settings → Integrations
            </a>
            . It is used when dispatching workflows.
          </p>

          <div>
            <Button type="button" variant="cta" size="sm" disabled={saving} onClick={handleSave}>
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
