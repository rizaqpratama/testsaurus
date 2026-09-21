'use client';

import { use } from 'react';
import ProjectGoogleChatNotificationSettings from '@/components/projects/ProjectGoogleChatNotificationSettings';

export default function ProjectNotificationsPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  return (
    <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
      <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">
        Notifications
      </h2>
      <p className="mb-4 mt-2 text-[var(--body-md)] text-[var(--body)]">
        Configure one Google Chat webhook for this project, then choose which automated test runs send ingest summaries.
      </p>
      <ProjectGoogleChatNotificationSettings projectId={Number(projectId)} />
    </section>
  );
}
