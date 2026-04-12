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
    <div className="p-6 max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-[var(--foreground)]">Edit Embedded Scenario</h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-1 font-mono">{scenario.title}</p>
      </div>
      <div className="bg-[var(--card)] rounded-xl border border-[var(--border)] p-6">
        <EmbeddedScenarioForm projectId={pid} scenario={scenario} />
      </div>
    </div>
  );
}
