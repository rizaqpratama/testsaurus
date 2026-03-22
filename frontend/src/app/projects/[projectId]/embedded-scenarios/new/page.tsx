'use client';

import { useParams } from 'next/navigation';
import EmbeddedScenarioForm from '@/components/embedded-scenarios/EmbeddedScenarioForm';

export default function NewEmbeddedScenarioPage() {
  const { projectId } = useParams<{ projectId: string }>();

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">New Embedded Scenario</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Create a reusable step sequence that can be called from other test cases
        </p>
      </div>
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-6">
        <EmbeddedScenarioForm projectId={Number(projectId)} />
      </div>
    </div>
  );
}
