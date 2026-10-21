'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { projectsApi } from '@/lib/api/projects';
import { testCasesApi, type RefIdSyncResult } from '@/lib/api/test-cases';
import { useHasScope } from '@/lib/useProjectScope';
import { Scope } from '@/lib/scopes';
import { useAppStore } from '@/store';

type SettingsPayload = { name: string; description: string; tcPrefix: string };

const TC_PREFIX_REGEX = /^[A-Z0-9]{1,10}$/;

export default function ProjectGeneralSettings({ projectId }: { projectId: number }) {
  const router = useRouter();
  const { refreshProjects, setActiveProject } = useAppStore();
  const canSync = useHasScope(Scope.WRITE_TEST_CASES);
  const [savedPrefix, setSavedPrefix] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [pendingSave, setPendingSave] = useState<SettingsPayload | null>(null);
  const busyRef = useRef(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<RefIdSyncResult | null>(null);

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
        setSavedPrefix(res.data.tcPrefix ?? '');
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Failed to load project settings.');
      })
      .finally(() => setLoading(false));
  }, [projectId]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (busyRef.current) return;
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

    const payload = { name, description, tcPrefix: tcPrefixNormalized };
    if (tcPrefixNormalized !== savedPrefix) {
      if (!canSync) {
        setError('You need permission to write test cases to change the prefix and synchronize references.');
        return;
      }
      setPendingSave(payload);
      return;
    }
    await saveSettings(payload, false);
  }

  async function synchronizeReferences() {
    setSyncing(true);
    setSyncError(null);
    setSyncResult(null);
    try {
      const result = await testCasesApi.syncRefIds(projectId);
      setSyncResult(result.data);
    } catch (e: unknown) {
      setSyncError(e instanceof Error ? e.message : 'Could not synchronize references. Please try again.');
    } finally {
      setSyncing(false);
    }
  }

  async function saveSettings(payload: SettingsPayload, sync: boolean) {
    if (busyRef.current) return;
    busyRef.current = true;
    setSaving(true);
    setError(null);
    setSuccess(null);
    if (sync) {
      setSyncResult(null);
      setSyncError(null);
    }
    try {
      await projectsApi.update(projectId, { ...payload, tcPrefix: payload.tcPrefix || null });
      refreshProjects();
      setProjectName(payload.name);
      setProjectDescription(payload.description);
      setTcPrefix(payload.tcPrefix);
      setSavedPrefix(payload.tcPrefix);
      setPendingSave(null);
      if (sync) {
        await synchronizeReferences();
      } else {
        setSuccess('Project settings updated.');
      }
    } catch (e: unknown) {
      setPendingSave(null);
      setError(e instanceof Error ? e.message : 'Failed to update project settings.');
    } finally {
      setSaving(false);
      busyRef.current = false;
    }
  }

  async function retrySync() {
    if (busyRef.current || !canSync) return;
    busyRef.current = true;
    try {
      await synchronizeReferences();
    } finally {
      busyRef.current = false;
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
    <div className="mx-auto max-w-6xl space-y-8">
      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">
          General
        </h2>

        {error && (
          <div role="alert" className="mb-4 mt-4 rounded-[var(--rounded-md)] border border-[var(--destructive)]/25 bg-[var(--destructive)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--destructive)]">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-4 mt-4 rounded-[var(--rounded-md)] border border-[var(--semantic-success)]/25 bg-[var(--semantic-success)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--semantic-success)]">
            {success}
          </div>
        )}

        <form className="mt-6" onSubmit={handleSave}>
          <fieldset disabled={saving || syncing} className="min-w-0 space-y-5">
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
                References will look like <span className="font-mono">{tcPrefixNormalized || 'TC'}-1</span>. Leave blank to use TC. Changing the prefix will ask you to confirm before updating existing test cases.
              </p>
              {tcPrefixError && <p className="mt-1 text-[var(--caption)] text-[var(--destructive)]">{tcPrefixError}</p>}
            </div>

            <div className="flex justify-end">
              <Button type="submit" variant="cta" disabled={saving || syncing}>
                {syncing ? 'Synchronizing references...' : saving ? 'Saving...' : 'Save General Settings'}
              </Button>
            </div>
          </fieldset>
        </form>
        {syncError && <div role="alert" className="mt-5 space-y-3 rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 p-4 text-sm text-[var(--destructive)]">
          <p className="font-medium">Prefix saved, but reference synchronization failed.</p>
          <p>{syncError}</p>
          <p>The saved prefix is <code>{savedPrefix || 'TC'}</code>. Existing test cases may still use their previous references.</p>
          <Button type="button" variant="secondary" className="min-h-10" disabled={!canSync || saving || syncing} onClick={retrySync}>Retry synchronization</Button>
        </div>}
        {syncResult && <div role="status" className="mt-5 space-y-4 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas)] p-4">
          <p className="text-sm font-medium text-[var(--ink)]">{syncResult.conflicts.length > 0 ? 'Prefix saved. Some test cases were not updated.' : 'Prefix saved. All test case references are in sync.'}</p>
          <p className="text-sm text-[var(--body)]">Synchronization complete: {syncResult.updated} updated, {syncResult.alreadySynced} already in sync, {syncResult.conflicts.length} skipped.</p>
          {syncResult.conflicts.length > 0 && <details className="rounded-[var(--rounded-md)] border border-[var(--hairline)] p-4">
            <summary className="cursor-pointer text-sm font-medium text-[var(--ink)]">Review skipped references ({syncResult.conflicts.length})</summary>
            <p className="mt-3 text-sm text-[var(--body)]">These references were preserved because their target is already in use.</p>
            <ul className="mt-3 max-h-72 space-y-3 overflow-y-auto">
              {syncResult.conflicts.map((conflict) => <li key={conflict.id} className="flex flex-wrap items-baseline justify-between gap-2 border-t border-[var(--hairline)] pt-3 text-sm">
                <Link href={`/projects/${projectId}/test-cases/${conflict.id}`} className="font-mono text-[var(--ink)] underline underline-offset-4">{conflict.refId || `Case #${conflict.id}`}</Link>
                <span className="text-[var(--body)]"><code>{conflict.target}</code> · {conflict.reason}</span>
              </li>)}
            </ul>
          </details>}
        </div>}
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
          <Button type="button" variant="destructive" onClick={handleDeleteIntent} disabled={deleting || saving || syncing}>
            Delete Project
          </Button>
        </div>
      </section>

      <Dialog open={pendingSave !== null} onOpenChange={(open) => { if (!open && !saving) setPendingSave(null); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Change test case reference prefix?</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-sm text-[var(--body)]">
            <div className="flex flex-wrap items-center gap-3 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas)] px-4 py-3 text-[var(--ink)]">
              <code>{savedPrefix || 'TC'}</code><ArrowRight aria-hidden="true" className="size-4" /><code>{pendingSave?.tcPrefix || 'TC'}</code>
            </div>
            <DialogDescription className="text-[var(--body)]">Proceed will save your settings, then update this project’s test case references in Testsaurus. Numeric suffixes stay the same. Conflicting references will be skipped and included in the report.</DialogDescription>
            <p className="font-medium text-[var(--ink)]">This change applies only to Testsaurus test cases. Your automation code will not be updated. You must manually update reference IDs in your automation code to match.</p>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" className="min-h-10" disabled={saving} onClick={() => setPendingSave(null)}>Cancel</Button>
            <Button type="button" variant="cta" className="min-h-10" disabled={saving} onClick={() => { if (pendingSave) void saveSettings(pendingSave, true); }}>{saving ? 'Saving...' : 'Proceed'}</Button>
          </div>
        </DialogContent>
      </Dialog>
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
