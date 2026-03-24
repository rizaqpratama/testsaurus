'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import type { TestCase } from '@/types';
import { testCasesApi } from '@/lib/api/test-cases';
import { parseSteps, expandEmbeddedCalls, colorizeStep as colorizeStepData } from '@/lib/gherkin';
import type { ExpandedStep } from '@/lib/gherkin';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Spinner from '@/components/ui/Spinner';


const STATUS_COLORS: Record<string, string> = {
  draft: '#94a3b8',
  active: '#22c55e',
  deprecated: '#f97316',
};

const PRIORITY_COLORS: Record<string, string> = {
  low: '#94a3b8',
  medium: '#3b82f6',
  high: '#f59e0b',
  critical: '#ef4444',
};

function renderColorizedStep(step: string) {
  const { keyword, colorClass, rest, indent } = colorizeStepData(step);
  if (!keyword) return <span className="text-gray-700 dark:text-gray-300">{step}</span>;
  return (
    <>
      <span className="select-none">{indent}</span>
      <span className={`font-semibold ${colorClass}`}>{keyword}</span>
      {' '}
      <span className="text-gray-800 dark:text-gray-200">{rest}</span>
    </>
  );
}

function StepsView({ steps }: { steps: ExpandedStep[] }) {
  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 px-4 py-3 bg-white dark:bg-gray-900 space-y-0.5">
      {steps.map((s, i) =>
        s.isMissing ? (
          <div key={i} className="font-mono text-sm leading-6 pl-1 text-amber-600 dark:text-amber-400 italic opacity-70">
            {renderColorizedStep(s.text)}
          </div>
        ) : (
          <div key={i} className="font-mono text-sm leading-6 pl-1">
            {renderColorizedStep(s.text)}
          </div>
        )
      )}
    </div>
  );
}

export default function EmbeddedScenarioDetailPage() {
  const { projectId, id } = useParams<{ projectId: string; id: string }>();
  const pid = Number(projectId);
  const sid = Number(id);
  const router = useRouter();

  const [scenario, setScenario] = useState<TestCase | null>(null);
  const [embeddedMap, setEmbeddedMap] = useState<Map<string, string[]>>(new Map());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    testCasesApi.get(sid).then((r) => setScenario(r.data));
    testCasesApi.listEmbedded(pid).then((r) => {
      setEmbeddedMap(new Map(r.data.map((es) => [es.title.toLowerCase(), parseSteps(es.content)])));
    });
  }, [sid, pid]);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await testCasesApi.delete(sid);
      router.push(`/projects/${pid}/embedded-scenarios`);
      router.refresh();
    } finally {
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  if (!scenario) {
    return <div className="flex items-center justify-center h-64"><Spinner /></div>;
  }

  const ref = scenario.refId ?? `TC-${scenario.id}`;
  const steps = scenario.content ? parseSteps(scenario.content).map((t) => ({ text: t })) : [];
  const expandedSteps = expandEmbeddedCalls(steps, embeddedMap);

  const copyCallSyntax = () => {
    navigator.clipboard.writeText(`When call("${scenario.title}")`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-2 mb-4 text-sm text-gray-500 dark:text-gray-400">
        <button onClick={() => router.push(`/projects/${pid}/embedded-scenarios`)} className="hover:text-gray-700 dark:hover:text-gray-200">
          ← Embedded Scenarios
        </button>
        <span>/</span>
        <span className="text-gray-900 dark:text-gray-100 truncate">{scenario.title}</span>
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-6 flex flex-col gap-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <svg className="w-5 h-5 text-violet-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
              <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">{scenario.title}</h1>
            </div>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <span className="font-mono text-xs px-2 py-0.5 rounded border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400">
                {ref}
              </span>
              <Badge label={scenario.status} color={STATUS_COLORS[scenario.status]} />
              <Badge label={scenario.priority} color={PRIORITY_COLORS[scenario.priority]} />
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400 border border-violet-200 dark:border-violet-800">
                Reusable
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href={`/projects/${pid}/embedded-scenarios/${sid}/edit`}>
              <Button variant="secondary" size="sm">Edit</Button>
            </Link>
          </div>
        </div>

        {/* Call syntax hint */}
        <button
          type="button"
          onClick={copyCallSyntax}
          className="flex items-center gap-2 px-3 py-2 rounded-lg bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-800 text-sm text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/30 transition-colors text-left"
          title="Click to copy"
        >
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
          <span>Call with: <code className="font-mono bg-violet-100 dark:bg-violet-800/40 px-1 rounded">When call(&quot;{scenario.title}&quot;)</code></span>
          {copied ? (
            <svg className="w-3.5 h-3.5 text-green-500 ml-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
            </svg>
          ) : (
            <svg className="w-3.5 h-3.5 text-violet-400 ml-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          )}
        </button>

        {scenario.tags?.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {scenario.tags.map((tag) => (
              <Badge key={tag.id} label={tag.name} color={tag.color} />
            ))}
          </div>
        )}

        {/* Steps */}
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Steps</h2>
          {expandedSteps.length > 0 ? (
            <StepsView steps={expandedSteps} />
          ) : (
            <div className="text-sm text-gray-400 dark:text-gray-500 italic border border-gray-100 dark:border-gray-800 rounded-md px-4 py-6 text-center bg-gray-50 dark:bg-gray-800/50">
              No steps yet — click Edit to add Gherkin steps
            </div>
          )}
        </div>

        {scenario.metadata?.length > 0 && (
          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Metadata</h2>
            <table className="w-full text-sm border border-gray-200 dark:border-gray-700 rounded-md overflow-hidden">
              <thead className="bg-gray-50 dark:bg-gray-800">
                <tr>
                  <th className="text-left px-4 py-2 text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">Key</th>
                  <th className="text-left px-4 py-2 text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                {scenario.metadata.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2 text-gray-700 dark:text-gray-300 font-medium">{m.key}</td>
                    <td className="px-4 py-2 text-gray-600 dark:text-gray-400">{m.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-between items-center pt-4 border-t border-gray-100 dark:border-gray-800">
          <span className="text-xs text-gray-400 dark:text-gray-500">
            Created: {new Date(scenario.createdAt).toLocaleString()} · Updated: {new Date(scenario.updatedAt).toLocaleString()}
          </span>
          <Button variant="destructive" size="sm" onClick={() => setConfirmOpen(true)}>Delete</Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Delete Embedded Scenario"
        description={`"${scenario.title}" will be permanently deleted. Any test cases that call it will show it as missing.`}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
