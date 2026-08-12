'use client';

import { useEffect } from 'react';
import { useAppStore } from '@/store';

/**
 * Keeps `activeProjectId` in step with the project in the URL.
 *
 * The store is only written by explicit project picks — the projects list and
 * the sidebar switcher — so landing directly on `/projects/:id/...` (a bookmark,
 * a shared link, a refresh, or any fresh browser where the persisted store is
 * empty) left `activeProjectId` null while the user was plainly inside a
 * project.
 *
 * That is not cosmetic. It hides every `activeProjectId`-gated control: the
 * ⌘K scope and AI toggles and its folder/tag/metadata filters, and it leaves
 * `currentProjectScopes` empty so permission-gated buttons disappear too.
 *
 * Renders nothing.
 */
export default function ActiveProjectSync({ projectId }: { projectId: number }) {
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const setActiveProject = useAppStore((s) => s.setActiveProject);

  useEffect(() => {
    if (!Number.isFinite(projectId)) return;
    // Only on a real change: setActiveProject also clears the active folder and
    // the loaded scopes, which we do not want to churn on every render.
    if (activeProjectId !== projectId) setActiveProject(projectId);
  }, [projectId, activeProjectId, setActiveProject]);

  return null;
}
