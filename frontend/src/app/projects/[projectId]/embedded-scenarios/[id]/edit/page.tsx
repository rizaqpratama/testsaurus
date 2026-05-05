'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import type { TestCase } from '@/types';
import { testCasesApi } from '@/lib/api/test-cases';
import EmbeddedScenarioForm from '@/components/embedded-scenarios/EmbeddedScenarioForm';
import Spinner from '@/components/ui/Spinner';

export default function EditEmbeddedScenarioPage() {
  const { projectId, id } = useParams<{ projectId: string; id: string }>();
  const pid = Number(projectId);
  const sid = Number(id);

  const [scenario, setScenario] = useState<TestCase | null>(null);

  useEffect(() => {
    testCasesApi.get(sid).then((r) => setScenario(r.data));
  }, [sid]);

  if (!scenario) {
    return <div className="flex items-center justify-center h-64"><Spinner /></div>;
  }

  return (
    <div className="mx-auto max-w-6xl bg-[var(--canvas)] px-6 py-[var(--space-section)]">
      <div className="mb-8">
        <h1 className="font-display text-[var(--display-lg)] font-normal leading-[1.2] tracking-[-0.72px] text-[var(--ink)]">Edit Embedded Scenario</h1>
        <p className="mt-2 font-mono text-[var(--body-sm)] text-[var(--muted)]">{scenario.title}</p>
      </div>
      <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <EmbeddedScenarioForm projectId={pid} scenario={scenario} />
      </div>
    </div>
  );
}
