'use client';

import { use } from 'react';
import ProjectMembersSettings from '@/components/projects/ProjectMembersSettings';

export default function MembersPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);

  return (
    <div className="mx-auto max-w-6xl bg-[var(--canvas)] px-6 py-[var(--space-section)]">
      <div className="mb-8">
        <h1 className="font-display text-[var(--display-lg)] font-normal leading-[1.2] tracking-[-0.72px] text-[var(--ink)]">
          Project Members
        </h1>
        <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
          Manage project members and assign project roles/scopes.
        </p>
      </div>

      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <ProjectMembersSettings projectId={Number(projectIdStr)} />
      </section>
    </div>
  );
}
