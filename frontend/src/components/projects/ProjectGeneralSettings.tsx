'use client';

import { useEffect, useMemo, useState } from 'react';
import Button from '@/components/ui/Button';
import { projectsApi } from '@/lib/api/projects';
import { useAppStore } from '@/store';
import { cn } from '@/lib/cn';

const TC_PREFIX_REGEX = /^[A-Z0-9]{1,10}$/;

export default function ProjectGeneralSettings({ projectId }: { projectId: number }) {
  const { refreshProjects } = useAppStore();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [projectName, setProjectName] = useState('');
  const [tcPrefix, setTcPrefix] = useState('');

  const tcPrefixNormalized = useMemo(() => tcPrefix.trim().toUpperCase(), [tcPrefix]);

  const tcPrefixError = useMemo(() => {
    if (!tcPrefixNormalized) return null;
    if (TC_PREFIX_REGEX.test(tcPrefixNormalized)) return null;
    return 'TC Ref prefix must be 1-10 uppercase alphanumeric characters.';
  }, [tcPrefixNormalized]);

  useEffect(() => {
    projectsApi.get(projectId)
      .then((res) => {
        setProjectName(res.data.name ?? '');
        setTcPrefix(res.data.tcPrefix ?? '');
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Failed to load project settings.');
      })
      .finally(() => setLoading(false));
  }, [projectId]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const name = projectName.trim();
    if (!name) {
      setError('Project name is required.');
      return;
    }
    if (tcPrefixError) {
      setError(tcPrefixError);
      return;
    }

    setSaving(true);
    try {
      await projectsApi.update(projectId, {
        name,
        tcPrefix: tcPrefixNormalized || null,
      });
      refreshProjects();
      setProjectName(name);
      setTcPrefix(tcPrefixNormalized);
      setSuccess('Project settings updated.');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update project settings.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="p-8 text-[var(--muted-foreground)]">Loading…</div>;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
        <h2 className="text-sm font-semibold text-[var(--foreground)] uppercase tracking-wider mb-4">General</h2>

        {error && (
          <div className="mb-4 px-3 py-2 rounded bg-[var(--destructive)]/10 text-[var(--destructive)] text-sm">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-4 px-3 py-2 rounded bg-[var(--accent)]/10 text-[var(--accent)] text-sm">
            {success}
          </div>
        )}

        <form className="space-y-4" onSubmit={handleSave}>
          <div>
            <label htmlFor="project-name" className="block text-xs font-medium text-[var(--foreground)] mb-1">
              Project Name
            </label>
            <input
              id="project-name"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Project name"
              className="w-full rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
            />
          </div>

          <div>
            <label htmlFor="tc-prefix" className="block text-xs font-medium text-[var(--foreground)] mb-1">
              TC Ref Prefix
            </label>
            <input
              id="tc-prefix"
              value={tcPrefix}
              onChange={(e) => setTcPrefix(e.target.value.toUpperCase())}
              placeholder="e.g. AUTH, CHECKOUT, API1"
              maxLength={10}
              className="w-full rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm font-mono text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
            />
            <p className="text-xs text-[var(--muted-foreground)] mt-1">
              Optional. If set, test case references will look like <span className="font-mono">{tcPrefixNormalized || 'TC'}-1</span>.
            </p>
            {tcPrefixError && <p className="text-xs text-[var(--destructive)] mt-1">{tcPrefixError}</p>}
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="cta" disabled={saving}>
              {saving ? 'Saving…' : 'Save General Settings'}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}