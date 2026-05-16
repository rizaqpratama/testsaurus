'use client';

import { use, useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { fetchAllTestCases } from '@/lib/api/expedio-runner';
import ExpedioRunnerSidebar from '@/components/expedio-runner/ExpedioRunnerSidebar';

const DonutChart = dynamic(
  () => import('@/components/expedio-runner/DonutChart'),
  { ssr: false }
);

interface TestCase {
  scenario_name: string;
  status: string;
}

export default function PlanKeyPage({
  params,
}: {
  params: Promise<{ projectId: string; plan_key: string }>;
}) {
  const { projectId, plan_key: buildKeyEncoded } = use(params);
  const buildKey = decodeURIComponent(buildKeyEncoded);
  const router = useRouter();
  const pid = Number(projectId);

  const [allTestCases, setAllTestCases] = useState<TestCase[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const data = await fetchAllTestCases(buildKey) as TestCase[];
        setAllTestCases(data);
      } catch {
        setAllTestCases([]);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [buildKey]);

  const passed = allTestCases.filter((tc) => tc.status?.toUpperCase() === 'PASSED').length;
  const failed = allTestCases.filter((tc) => tc.status?.toUpperCase() === 'FAILED').length;
  const notExecuted = allTestCases.filter(
    (tc) =>
      tc.status?.toUpperCase() === 'NOT EXECUTED' ||
      tc.status?.toUpperCase() === 'RUNNING' ||
      tc.status === ''
  ).length;
  const total = allTestCases.length;

  return (
    <div className="flex h-full overflow-hidden">
      <ExpedioRunnerSidebar buildKey={buildKey} projectId={pid} />

      <div className="flex-1 overflow-y-auto bg-[var(--canvas)]">
        <div className="mx-auto max-w-4xl px-6 py-8">
          <button
            onClick={() => router.push(`/projects/${projectId}/expedio-runner`)}
            className="mb-6 text-[var(--body-sm)] text-[var(--muted)] hover:text-[var(--ink)] transition-colors"
          >
            ← Back to Expedio Runner
          </button>

          <div className="mb-6">
            <h1 className="font-display text-[var(--display-md)] font-normal leading-[1.25] tracking-[-0.325px] text-[var(--ink)]">
              {buildKey}
            </h1>
            <p className="mt-1 text-[var(--body-sm)] text-[var(--muted)]">
              Real-time job status shown in sidebar.
            </p>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="size-6 rounded-full border-2 border-[var(--primary)] border-t-transparent animate-spin" />
              <span className="ml-3 text-[var(--body-sm)] text-[var(--muted)]">Loading test cases...</span>
            </div>
          ) : (
            <DonutChart
              passed={passed}
              failed={failed}
              notExecuted={notExecuted}
              total={total}
            />
          )}
        </div>
      </div>
    </div>
  );
}