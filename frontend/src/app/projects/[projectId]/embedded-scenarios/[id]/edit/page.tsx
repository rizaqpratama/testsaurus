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
        <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">Edit Embedded Scenario</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 font-mono">{scenario.title}</p>
      </div>
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-6">
        <EmbeddedScenarioForm projectId={pid} scenario={scenario} />
      </div>
    </div>
  );
}
