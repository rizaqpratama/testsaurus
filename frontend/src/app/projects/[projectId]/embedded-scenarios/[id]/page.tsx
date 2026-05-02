'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import type { TestCase } from '@/types';
import { testCasesApi } from '@/lib/api/test-cases';
import { parseSteps, expandEmbeddedCalls, colorizeStep as colorizeStepData } from '@/lib/gherkin';
import type { ExpandedStep } from '@/lib/gherkin';
import { Badge } from '@/components/ui/Badge';
import ColorBadge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Spinner from '@/components/ui/Spinner';


const STATUS_BADGE_VARIANT: Record<string, string> = {
  draft: 'default',
  active: 'secondary',
  deprecated: 'outline',
};

const PRIORITY_BADGE_VARIANT: Record<string, string> = {
  low: 'default',
  medium: 'secondary',
  high: 'outline',
  critical: 'destructive',
};

// Tailwind must scan these classes in JSX — do NOT move to a plain TS file.
const KEYWORD_COLOR: Record<string, string> = {
  given: 'text-[#2d6a4f] dark:text-[#9fc9a2]',
  when:  'text-[#9a6700] dark:text-[#dfa88f]',
  then:  'text-[#1a65a8] dark:text-[#9fbbe0]',
  and:   'text-[#6741d9] dark:text-[#c0a8dd]',
  but:   'text-[#cf2d56] dark:text-[#cf2d56]',
};

function renderColorizedStep(step: string) {
  const { keyword, rest, indent } = colorizeStepData(step);
  if (!keyword) return <span className="text-[var(--foreground)]">{step}</span>;
  const colorClass = KEYWORD_COLOR[keyword.toLowerCase()] ?? '';
  return (
    <>
      <span className="select-none">{indent}</span>
      <span className={`font-semibold ${colorClass}`}>{keyword}</span>
      {' '}
      <span className="text-[var(--foreground)]">{rest}</span>
    </>
  );
}

function StepsView({ steps }: { steps: ExpandedStep[] }) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-200)] px-4 py-3 space-y-0.5">
      {steps.map((s, i) =>
        s.isMissing ? (
          <div key={i} className="font-mono text-sm leading-6 pl-1 text-[var(--gold)] italic opacity-70">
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
      <div className="flex items-center gap-2 mb-4 text-sm text-[var(--muted-foreground)]">
        <button onClick={() => router.push(`/projects/${pid}/embedded-scenarios`)} className="hover:text-[var(--foreground)]">
          ← Embedded Scenarios
        </button>
        <span>/</span>
        <span className="text-[var(--foreground)] truncate">{scenario.title}</span>
      </div>

      <div className="bg-[var(--card)] rounded-xl border border-[var(--border)] p-6 flex flex-col gap-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <svg className="w-5 h-5 text-[var(--accent)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
              </svg>
              <h1 className="text-xl font-bold text-[var(--foreground)]">{scenario.title}</h1>
            </div>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <span className="font-mono text-xs px-2 py-0.5 rounded border border-[var(--border-medium)] bg-[var(--surface-400)] text-[var(--muted-foreground)]">
                {ref}
              </span>
              <ColorBadge label={scenario.status} color={scenario.status === 'active' ? 'var(--chart-2)' : scenario.status === 'deprecated' ? 'var(--gold)' : 'var(--muted-foreground)'} />
              <ColorBadge label={scenario.priority} color={scenario.priority === 'critical' ? 'var(--destructive)' : scenario.priority === 'high' ? 'var(--gold)' : scenario.priority === 'medium' ? 'var(--chart-4)' : 'var(--muted-foreground)'} />
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/20">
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
          className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--surface-200)] border border-[var(--accent)]/20 text-sm text-[var(--foreground)] hover:border-[var(--accent)]/30 transition-colors text-left"
          title="Click to copy"
        >
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
          </svg>
          <span>Call with: <code className="font-mono bg-[var(--surface-400)] text-[var(--foreground)] px-1 rounded">When call(&quot;{scenario.title}&quot;)</code></span>
          {copied ? (
            <svg className="w-3.5 h-3.5 text-[var(--chart-2)] ml-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
            </svg>
          ) : (
            <svg className="w-3.5 h-3.5 text-[var(--accent)] ml-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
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

        {/* Steps */}
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">Steps</h2>
          {expandedSteps.length > 0 ? (
            <StepsView steps={expandedSteps} />
          ) : (
            <div className="text-sm text-[var(--muted-foreground)] italic border border-[var(--border)] rounded-md px-4 py-6 text-center bg-[var(--surface-300)]">
              No steps yet — click Edit to add Gherkin steps
            </div>
          )}
        </div>

        {scenario.metadata?.length > 0 && (
          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Metadata</h2>
            <table className="w-full text-sm border border-[var(--border)] rounded-md overflow-hidden">
              <thead className="bg-[var(--surface-300)]">
                <tr>
                  <th className="text-left px-4 py-2 text-xs font-medium text-[var(--muted-foreground)] uppercase">Key</th>
                  <th className="text-left px-4 py-2 text-xs font-medium text-[var(--muted-foreground)] uppercase">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {scenario.metadata.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2 text-[var(--foreground)] font-medium">{m.key}</td>
                    <td className="px-4 py-2 text-[var(--muted-foreground)]">{m.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-between items-center pt-4 border-t border-[var(--border)]">
          <span className="text-xs text-[var(--muted-foreground)]">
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
