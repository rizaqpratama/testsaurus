'use client';

import { useEffect, useMemo, useState } from 'react';
import Button from '@/components/ui/Button';
import { projectsApi } from '@/lib/api/projects';
import { useAppStore } from '@/store';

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
    projectsApi
      .get(projectId)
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

  if (loading) return <div className="p-8 text-[var(--body)]">Loading...</div>;

  return (
    <div className="space-y-8">
      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">
          General
        </h2>

        {error && (
          <div className="mb-4 mt-4 rounded-[var(--rounded-md)] border border-[var(--semantic-error)]/25 bg-[var(--semantic-error)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--semantic-error)]">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-4 mt-4 rounded-[var(--rounded-md)] border border-[var(--semantic-success)]/25 bg-[var(--semantic-success)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--semantic-success)]">
            {success}
          </div>
        )}

        <form className="mt-6 space-y-5" onSubmit={handleSave}>
          <div>
            <label
              htmlFor="project-name"
              className="mb-2 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]"
            >
              Project Name
            </label>
            <input
              id="project-name"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Project name"
              className="h-[44px] w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none focus:border-[var(--hairline-strong)]"
            />
          </div>

          <div>
            <label
              htmlFor="tc-prefix"
              className="mb-2 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]"
            >
              TC Ref Prefix
            </label>
            <input
              id="tc-prefix"
              value={tcPrefix}
              onChange={(e) => setTcPrefix(e.target.value.toUpperCase())}
              placeholder="e.g. AUTH, CHECKOUT, API1"
              maxLength={10}
              className="h-[44px] w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 font-mono text-[var(--code-size)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none focus:border-[var(--hairline-strong)]"
            />
            <p className="mt-1 text-[var(--caption)] text-[var(--muted)]">
              Optional. If set, test case references will look like <span className="font-mono">{tcPrefixNormalized || 'TC'}-1</span>.
            </p>
            {tcPrefixError && <p className="mt-1 text-[var(--caption)] text-[var(--semantic-error)]">{tcPrefixError}</p>}
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="cta" disabled={saving}>
              {saving ? 'Saving...' : 'Save General Settings'}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
