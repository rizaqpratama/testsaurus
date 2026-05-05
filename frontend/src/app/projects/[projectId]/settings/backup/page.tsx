'use client';

import { use } from 'react';
import ProjectBackupSettings from '@/components/projects/ProjectBackupSettings';
import ProjectScheduleSettings from '@/components/projects/ProjectScheduleSettings';

export default function BackupPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);
  const projectId = Number(projectIdStr);

  return (
    <div className="space-y-8">
      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">
          Backup & Restore
        </h2>
        <p className="mb-4 mt-2 text-[var(--body-md)] text-[var(--body)]">
          Create project backups, review backup history, and restore a backup ZIP.
        </p>
        <ProjectBackupSettings projectId={projectId} />
      </section>

      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">
          Backup Schedule
        </h2>
        <p className="mb-4 mt-2 text-[var(--body-md)] text-[var(--body)]">
          Set up automated backups for this project using cron expressions.
        </p>
        <ProjectScheduleSettings projectId={projectId} />
      </section>
    </div>
  );
}
