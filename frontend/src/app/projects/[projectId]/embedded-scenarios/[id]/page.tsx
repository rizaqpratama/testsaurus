'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import type { TestCase } from '@/types';
import { testCasesApi } from '@/lib/api/test-cases';
import { parseSteps, expandEmbeddedCalls, colorizeStep as colorizeStepData } from '@/lib/gherkin';
import type { ExpandedStep } from '@/lib/gherkin';
import ColorBadge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Spinner from '@/components/ui/Spinner';

const KEYWORD_COLOR: Record<string, string> = {
  given: 'text-[#2d6a4f] dark:text-[#9fc9a2]',
  when: 'text-[#9a6700] dark:text-[#dfa88f]',
  then: 'text-[#1a65a8] dark:text-[#9fbbe0]',
  and: 'text-[#6741d9] dark:text-[#c0a8dd]',
  but: 'text-[#cf2d56] dark:text-[#cf2d56]',
};

function renderColorizedStep(step: string) {
  const { keyword, rest, indent } = colorizeStepData(step);
  if (!keyword) return <span className="text-[var(--ink)]">{step}</span>;
  const colorClass = KEYWORD_COLOR[keyword.toLowerCase()] ?? '';
  return (
    <>
      <span className="select-none">{indent}</span>
      <span className={`font-semibold ${colorClass}`}>{keyword}</span>{' '}
      <span className="text-[var(--ink)]">{rest}</span>
    </>
  );
}

function StepsView({ steps }: { steps: ExpandedStep[] }) {
  return (
    <div className="space-y-0.5 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-4 py-3">
      {steps.map((s, i) =>
        s.isMissing ? (
          <div key={i} className="pl-1 font-mono text-sm italic leading-6 text-[var(--timeline-done)] opacity-75">
            {renderColorizedStep(s.text)}
          </div>
        ) : (
          <div key={i} className="pl-1 font-mono text-sm leading-6">
            {renderColorizedStep(s.text)}
          </div>
        ),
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
    return <div className="flex h-64 items-center justify-center"><Spinner /></div>;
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
    <div className="mx-auto max-w-6xl bg-[var(--canvas)] px-6 py-[var(--space-section)]">
      <div className="mb-4 flex items-center gap-2 text-[var(--caption)] text-[var(--muted)]">
        <button onClick={() => router.push(`/projects/${pid}/embedded-scenarios`)} className="hover:text-[var(--ink)]">
          Back to Embedded Scenarios
        </button>
        <span>/</span>
        <span className="truncate text-[var(--ink)]">{scenario.title}</span>
      </div>

      <div className="flex flex-col gap-6 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="mb-1 flex items-center gap-2">
              <svg className="h-5 w-5 shrink-0 text-[var(--primary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
              </svg>
              <h1 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">{scenario.title}</h1>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="rounded-[var(--rounded-xs)] border border-[var(--hairline)] bg-[var(--surface-strong)] px-2 py-0.5 font-mono text-[var(--caption)] text-[var(--muted)]">
                {ref}
              </span>
              <ColorBadge label={scenario.status} color={scenario.status === 'active' ? 'var(--chart-2)' : scenario.status === 'deprecated' ? 'var(--gold)' : 'var(--muted-foreground)'} />
              <ColorBadge label={scenario.priority} color={scenario.priority === 'critical' ? 'var(--destructive)' : scenario.priority === 'high' ? 'var(--gold)' : scenario.priority === 'medium' ? 'var(--chart-4)' : 'var(--muted-foreground)'} />
              <span className="inline-flex items-center gap-1 rounded-[var(--rounded-pill)] border border-[var(--primary)]/20 bg-[var(--primary)]/10 px-2 py-0.5 text-[var(--caption)] font-medium text-[var(--primary)]">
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

        <button
          type="button"
          onClick={copyCallSyntax}
          className="flex items-center gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-left text-[var(--body-sm)] text-[var(--ink)] transition-colors hover:border-[var(--hairline-strong)]"
          title="Click to copy"
        >
          <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
          </svg>
          <span>Call with: <code className="rounded-[var(--rounded-xs)] bg-[var(--surface-strong)] px-1 font-mono text-[var(--caption)] text-[var(--ink)]">When call(&quot;{scenario.title}&quot;)</code></span>
          {copied ? (
            <svg className="ml-auto h-3.5 w-3.5 text-[var(--semantic-success)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
            </svg>
          ) : (
            <svg className="ml-auto h-3.5 w-3.5 text-[var(--primary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          )}
        </button>

        {scenario.tags?.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {scenario.tags.map((tag) => (
              <ColorBadge key={tag.id} label={tag.name} color={tag.color} />
            ))}
          </div>
        )}

        <div className="flex flex-col gap-2">
          <h2 className="text-[var(--title-md)] font-semibold text-[var(--ink)]">Steps</h2>
          {expandedSteps.length > 0 ? (
            <StepsView steps={expandedSteps} />
          ) : (
            <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-4 py-6 text-center text-[var(--body-sm)] italic text-[var(--muted)]">
              No steps yet - click Edit to add Gherkin steps
            </div>
          )}
        </div>

        {scenario.metadata?.length > 0 && (
          <div className="flex flex-col gap-2">
            <h2 className="text-[var(--title-md)] font-semibold text-[var(--ink)]">Metadata</h2>
            <table className="w-full overflow-hidden rounded-[var(--rounded-md)] border border-[var(--hairline)] text-[var(--body-sm)]">
              <thead className="bg-[var(--canvas-soft)]">
                <tr>
                  <th className="px-4 py-2 text-left text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--muted)]">Key</th>
                  <th className="px-4 py-2 text-left text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--muted)]">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)]">
                {scenario.metadata.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2 font-medium text-[var(--ink)]">{m.key}</td>
                    <td className="px-4 py-2 text-[var(--body)]">{m.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-[var(--hairline)] pt-4">
          <span className="text-[var(--caption)] text-[var(--muted)]">
            Created: {new Date(scenario.createdAt).toLocaleString()} - Updated: {new Date(scenario.updatedAt).toLocaleString()}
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
