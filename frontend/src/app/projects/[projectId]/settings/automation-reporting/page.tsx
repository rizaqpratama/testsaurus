'use client';

import { use } from 'react';
import ProjectAutomationReportingSettings from '@/components/projects/ProjectAutomationReportingSettings';

export default function AutomationReportingPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  return <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6"><h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">Test Runs Measurement</h2><p className="mb-4 mt-2 text-[var(--body-md)] text-[var(--body)]">Choose the automated test runs used for the project failure-rate dashboard card.</p><ProjectAutomationReportingSettings projectId={Number(projectId)} /></section>;
}
