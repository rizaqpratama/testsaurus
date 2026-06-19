'use client';

import { use } from 'react';
import ProjectArchivalSettings from '@/components/projects/ProjectArchivalSettings';

export default function ArchivalPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);
  const projectId = Number(projectIdStr);

  return (
    <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
      <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">
        Test Run Archival
      </h2>
      <p className="mb-4 mt-2 text-[var(--body-md)] text-[var(--body)]">
        Create project-specific retention policies that hard-delete matching test runs on a schedule.
      </p>
      <ProjectArchivalSettings projectId={projectId} />
    </section>
  );
}
