'use client';

import { use, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import { projectsApi } from '@/lib/api/projects';
import { useAppStore } from '@/store';
import { cn } from '@/lib/cn';
import ProjectMembersSettings from '@/components/projects/ProjectMembersSettings';
import ProjectBackupSettings from '@/components/projects/ProjectBackupSettings';

const TC_PREFIX_REGEX = /^[A-Z0-9]{1,10}$/;

const SECTIONS = [
  { id: 'general', label: '1. General' },
  { id: 'members', label: '2. Members setting' },
  { id: 'backup', label: '3. Backup & Restore' },
] as const;

export default function ProjectSettingsPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);
  const projectId = Number(projectIdStr);
  const router = useRouter();
  const { currentUser, userReady, refreshProjects } = useAppStore();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<(typeof SECTIONS)[number]['id']>('general');

  const [projectName, setProjectName] = useState('');
  const [tcPrefix, setTcPrefix] = useState('');

  const isSuperAdmin = currentUser?.isSuperAdmin ?? false;
  const tcPrefixNormalized = useMemo(() => tcPrefix.trim().toUpperCase(), [tcPrefix]);

  const tcPrefixError = useMemo(() => {
    if (!tcPrefixNormalized) return null;
    if (TC_PREFIX_REGEX.test(tcPrefixNormalized)) return null;
    return 'TC Ref prefix must be 1-10 uppercase alphanumeric characters.';
  }, [tcPrefixNormalized]);

  useEffect(() => {
    if (!userReady) return;
    if (!isSuperAdmin) {
      router.replace(`/projects/${projectId}`);
      return;
    }

    projectsApi.get(projectId)
      .then((res) => {
        setProjectName(res.data.name ?? '');
        setTcPrefix(res.data.tcPrefix ?? '');
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Failed to load project settings.');
      })
      .finally(() => setLoading(false));
  }, [isSuperAdmin, projectId, router, userReady]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActiveSection(visible[0].target.id as (typeof SECTIONS)[number]['id']);
        }
      },
      { rootMargin: '-20% 0px -70% 0px', threshold: 0.01 },
    );

    SECTIONS.forEach((section) => {
      const el = document.getElementById(section.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  async function handleSaveGeneral(e: React.FormEvent) {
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

  if (loading) return <div className="p-8 text-gray-400">Loading…</div>;

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Project Settings</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Configure settings for this project.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6">
        <aside className="lg:sticky lg:top-6 self-start rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3">
          <nav className="space-y-1 text-sm">
            <a
              href="#general"
              className={cn(
                'block rounded-md px-2 py-1.5 font-medium',
                activeSection === 'general'
                  ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/20 dark:text-brand-400'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800',
              )}
            >
              1. General
            </a>
            <a
              href="#general-name"
              className="block rounded-md px-5 py-1 text-xs text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              a. Update Project name
            </a>
            <a
              href="#general-prefix"
              className="block rounded-md px-5 py-1 text-xs text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              b. Set tcRef prefix
            </a>
            <a
              href="#members"
              className={cn(
                'block rounded-md px-2 py-1.5 font-medium',
                activeSection === 'members'
                  ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/20 dark:text-brand-400'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800',
              )}
            >
              2. Members setting
            </a>
            <a
              href="#backup"
              className={cn(
                'block rounded-md px-2 py-1.5 font-medium',
                activeSection === 'backup'
                  ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/20 dark:text-brand-400'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800',
              )}
            >
              3. Backup & Restore
            </a>
          </nav>
        </aside>

        <main className="space-y-6">
          {error && (
            <div className="px-3 py-2 rounded bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm">
              {error}
            </div>
          )}
          {success && (
            <div className="px-3 py-2 rounded bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 text-sm">
              {success}
            </div>
          )}

          <section id="general" className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-5 scroll-mt-6">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">1. General</h2>
            <form className="mt-4 space-y-4" onSubmit={handleSaveGeneral}>
              <div id="general-name" className="scroll-mt-6">
                <label htmlFor="project-name" className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                  a. Update Project name
                </label>
                <input
                  id="project-name"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="Project name"
                  className="w-full rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 outline-none focus:ring-1 focus:ring-brand-400"
                />
              </div>

              <div id="general-prefix" className="scroll-mt-6">
                <label htmlFor="tc-prefix" className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                  b. Set tcRef prefix
                </label>
                <input
                  id="tc-prefix"
                  value={tcPrefix}
                  onChange={(e) => setTcPrefix(e.target.value.toUpperCase())}
                  placeholder="e.g. AUTH, CHECKOUT, API1"
                  maxLength={10}
                  className="w-full rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm font-mono text-gray-900 dark:text-gray-100 outline-none focus:ring-1 focus:ring-brand-400"
                />
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Optional. If set, test case references will look like <span className="font-mono">{tcPrefixNormalized || 'TC'}-1</span>.
                </p>
                {tcPrefixError && <p className="text-xs text-red-500 mt-1">{tcPrefixError}</p>}
              </div>

              <div className="flex justify-end">
                <Button type="submit" disabled={saving}>
                  {saving ? 'Saving…' : 'Save General Settings'}
                </Button>
              </div>
            </form>
          </section>

          <section id="members" className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-5 scroll-mt-6">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">2. Members setting</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">
              Manage project members and assign project roles/scopes.
            </p>
            <div className="mt-4">
              <ProjectMembersSettings projectId={projectId} />
            </div>
          </section>

          <section id="backup" className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-5 scroll-mt-6">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">3. Backup & Restore</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">
              Create project backups, review backup history, and restore a backup ZIP.
            </p>
            <div className="mt-4">
              <ProjectBackupSettings projectId={projectId} />
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
