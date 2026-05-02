'use client';

import { use } from 'react';
import ProjectBackupSettings from '@/components/projects/ProjectBackupSettings';

export default function BackupPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
        <h2 className="text-sm font-semibold text-[var(--foreground)] uppercase tracking-wider mb-2">Backup & Restore</h2>
        <p className="text-sm text-[var(--muted-foreground)] mb-4">
          Create project backups, review backup history, and restore a backup ZIP.
        </p>
        <ProjectBackupSettings projectId={Number(projectIdStr)} />
      </section>
    </div>
  );
}