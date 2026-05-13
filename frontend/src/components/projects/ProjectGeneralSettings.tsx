'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { projectsApi } from '@/lib/api/projects';
import { useAppStore } from '@/store';

const TC_PREFIX_REGEX = /^[A-Z0-9]{1,10}$/;

export default function ProjectGeneralSettings({ projectId }: { projectId: number }) {
  const router = useRouter();
  const { refreshProjects, setActiveProject } = useAppStore();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [tcPrefix, setTcPrefix] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const tcPrefixNormalized = useMemo(() => tcPrefix.trim().toUpperCase(), [tcPrefix]);

  const tcPrefixError = useMemo(() => {
    if (!tcPrefixNormalized) return null;
    if (TC_PREFIX_REGEX.test(tcPrefixNormalized)) return null;
    return 'TC Ref prefix must be 1-10 uppercase alphanumeric characters.';
  }, [tcPrefixNormalized]);

  const deleteConfirmationMatches = useMemo(() => {
    const targetName = projectName.trim();
    return targetName.length > 0 && deleteConfirmText.trim() === targetName;
  }, [deleteConfirmText, projectName]);

  useEffect(() => {
    projectsApi
      .get(projectId)
      .then((res) => {
        setProjectName(res.data.name ?? '');
        setProjectDescription(res.data.description ?? '');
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
    const description = projectDescription.trim();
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
        description,
        tcPrefix: tcPrefixNormalized || null,
      });
      refreshProjects();
      setProjectName(name);
      setProjectDescription(description);
      setTcPrefix(tcPrefixNormalized);
      setSuccess('Project settings updated.');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update project settings.');
    } finally {
      setSaving(false);
    }
  }

  function handleDeleteIntent() {
    setDeleteError(null);
    if (!deleteConfirmationMatches) {
      setDeleteError(`Type "${projectName.trim()}" to enable project deletion.`);
      return;
    }
    setDeleteConfirmOpen(true);
  }

  async function handleDeleteProject() {
    setDeleteError(null);
    setDeleting(true);
    try {
      await projectsApi.delete(projectId);
      setActiveProject(null);
      refreshProjects();
      setDeleteConfirmOpen(false);
      router.push('/projects');
      router.refresh();
    } catch (e: unknown) {
      setDeleteError(e instanceof Error ? e.message : 'Failed to delete project.');
    } finally {
      setDeleting(false);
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
          <div className="mb-4 mt-4 rounded-[var(--rounded-md)] border border-[var(--destructive)]/25 bg-[var(--destructive)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--destructive)]">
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
              className="mb-2 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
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
              htmlFor="project-description"
              className="mb-2 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
            >
              Project Description
            </label>
            <textarea
              id="project-description"
              value={projectDescription}
              onChange={(e) => setProjectDescription(e.target.value)}
              placeholder="Optional description"
              rows={4}
              className="w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none focus:border-[var(--hairline-strong)]"
            />
          </div>

          <div>
            <label
              htmlFor="tc-prefix"
              className="mb-2 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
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
            {tcPrefixError && <p className="mt-1 text-[var(--caption)] text-[var(--destructive)]">{tcPrefixError}</p>}
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="cta" disabled={saving}>
              {saving ? 'Saving...' : 'Save General Settings'}
            </Button>
          </div>
        </form>
      </section>

      <section className="rounded-[var(--rounded-lg)] border border-[var(--destructive)]/25 bg-[var(--destructive)]/10 p-6">
        <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">
          Danger Zone
        </h2>
        <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
          Deleting this project permanently removes all related data. This action cannot be undone.
        </p>

        {deleteError && (
          <div className="mb-4 mt-4 rounded-[var(--rounded-md)] border border-[var(--destructive)]/25 bg-[var(--destructive)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--destructive)]">
            {deleteError}
          </div>
        )}

        <div className="mt-5">
          <label
            htmlFor="delete-project-confirm"
            className="mb-2 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
          >
            Type project name to confirm
          </label>
          <input
            id="delete-project-confirm"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder={projectName.trim()}
            className="h-[44px] w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none focus:border-[var(--hairline-strong)]"
          />
        </div>

        <div className="mt-5 flex justify-end">
          <Button type="button" variant="destructive" onClick={handleDeleteIntent} disabled={deleting}>
            Delete Project
          </Button>
        </div>
      </section>

      <ConfirmDialog
        open={deleteConfirmOpen}
        title="Delete Project"
        description="This will permanently delete the project and all related data."
        confirmLabel="Delete Project"
        loading={deleting}
        onConfirm={handleDeleteProject}
        onCancel={() => {
          if (!deleting) setDeleteConfirmOpen(false);
        }}
      />
    </div>
  );
}
