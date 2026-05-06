'use client';

import { useParams } from 'next/navigation';
import EmbeddedScenarioForm from '@/components/embedded-scenarios/EmbeddedScenarioForm';

export default function NewEmbeddedScenarioPage() {
  const { projectId } = useParams<{ projectId: string }>();

  return (
    <div className="mx-auto max-w-6xl bg-[var(--canvas)] px-6 py-[var(--space-section)]">
      <div className="mb-8">
        <h1 className="font-display text-[var(--display-lg)] font-normal leading-[1.2] tracking-[-0.72px] text-[var(--ink)]">New Embedded Scenario</h1>
        <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
          Create a reusable step sequence that can be called from other test cases
        </p>
      </div>
      <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <EmbeddedScenarioForm projectId={Number(projectId)} />
      </div>
    </div>
  );
}
