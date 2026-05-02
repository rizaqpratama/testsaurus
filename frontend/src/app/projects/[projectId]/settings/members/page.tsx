'use client';

import { use } from 'react';
import ProjectMembersSettings from '@/components/projects/ProjectMembersSettings';

export default function MembersPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
        <h2 className="text-sm font-semibold text-[var(--foreground)] uppercase tracking-wider mb-2">Members</h2>
        <p className="text-sm text-[var(--muted-foreground)] mb-4">
          Manage project members and assign project roles/scopes.
        </p>
        <ProjectMembersSettings projectId={Number(projectIdStr)} />
      </section>
    </div>
  );
}