'use client';

import { use } from 'react';
import ProjectMembersSettings from '@/components/projects/ProjectMembersSettings';

export default function MembersPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);
  return (
    <div className="space-y-8">
      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">Members</h2>
        <p className="mb-4 mt-2 text-[var(--body-md)] text-[var(--body)]">
          Manage project members and assign project roles/scopes.
        </p>
        <ProjectMembersSettings projectId={Number(projectIdStr)} />
      </section>
    </div>
  );
}
