'use client';

import { useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import { projectsApi } from '@/lib/api/projects';
import type { Project } from '@/types';

const STORAGE_KEY = 'testsaurus:github-connect-state';

export default function ProjectGithubSettings({ projectId }: { projectId: number }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);

  useEffect(() => {
    projectsApi
      .get(projectId)
      .then((res) => setProject(res.data))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to load project.'))
      .finally(() => setLoading(false));
  }, [projectId]);

  async function handleConnect() {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await projectsApi.startGithubConnect(projectId);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ state: res.data.state, projectId }));
      window.location.href = res.data.authorizeUrl;
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to start GitHub connect flow.');
      setSaving(false);
    }
  }

  async function handleDisconnect() {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await projectsApi.disconnectGithub(projectId);
      setProject(res.data);
      setSuccess('GitHub App disconnected.');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to disconnect GitHub.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="p-8 text-[var(--body)]">Loading...</div>;

  const isConnected = !!project?.githubInstallationId;

  return (
    <div className="space-y-8">
      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">
          GitHub App
        </h2>
        <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
          Connect a GitHub App installation to enable workflow dispatch and check runs for automated test runs in this project.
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

        <div className="mt-6">
          {isConnected ? (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3 rounded-[var(--rounded-md)] border border-[var(--semantic-success)]/30 bg-[var(--semantic-success)]/8 px-4 py-3">
                <span className="inline-flex h-2 w-2 rounded-full bg-[var(--semantic-success)]" />
                <div className="flex-1 text-[var(--body-sm)] text-[var(--ink)]">
                  <span className="font-medium">Connected</span>
                  {project?.githubRepoOwner && (
                    <span className="ml-2 text-[var(--muted)]">— installed on <span className="font-mono">{project.githubRepoOwner}</span></span>
                  )}
                </div>
              </div>
              <p className="text-[var(--body-sm)] text-[var(--muted)]">
                The GitHub App is installed on this account or organization. Per-workflow repository settings (repo name, default branch) are configured under <strong>Plans and Workflows</strong>.
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" disabled={saving} onClick={handleConnect}>
                  {saving ? 'Redirecting...' : 'Reconnect / Change Installation'}
                </Button>
                <Button type="button" variant="destructive" disabled={saving} onClick={handleDisconnect}>
                  {saving ? 'Disconnecting...' : 'Disconnect'}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-4 py-3">
                <span className="inline-flex h-2 w-2 rounded-full bg-[var(--muted-soft)]" />
                <span className="text-[var(--body-sm)] text-[var(--muted)]">Not connected</span>
              </div>
              <p className="text-[var(--body-sm)] text-[var(--muted)]">
                You'll be redirected to GitHub to install the app on your account or organization. Only one installation is needed per org — it grants access to all repositories.
              </p>
              <div>
                <Button type="button" variant="cta" disabled={saving} onClick={handleConnect}>
                  {saving ? 'Redirecting...' : 'Connect GitHub App'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
