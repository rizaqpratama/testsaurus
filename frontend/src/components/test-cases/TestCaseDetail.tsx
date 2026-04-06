'use client';

import Link from 'next/link';
import { useState, useCallback, useEffect, useMemo } from 'react';
import type { TestCase } from '@/types';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import { injectTagsIntoContent, compileScenarioOutline, colorizeStep as colorizeStepData, parseSteps, parseStepsWithTables, expandEmbeddedCalls } from '@/lib/gherkin';
import type { CompiledScenario, ExpandedStep } from '@/lib/gherkin';
import { testCasesApi } from '@/lib/api/test-cases';
import type { SimilarTestCase } from '@/lib/api/test-cases';
import { auditLogsApi } from '@/lib/api/audit-logs';
import type { AuditLogEntry, EntityActors } from '@/lib/api/audit-logs';
import { testRunsApi } from '@/lib/api/test-runs';
import { useAppStore } from '@/store';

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

interface TestCaseDetailProps {
  testCase: TestCase;
  projectId: number;
}

function DataTable({ rows }: { rows: string[][] }) {
  if (rows.length === 0) return null;
  const hasHeader = rows.length > 1;
  const [header, ...body] = hasHeader ? rows : [[], ...rows];
  return (
    <div className="mt-1 mb-1 ml-6 overflow-x-auto">
      <table className="text-xs font-mono border border-gray-200 dark:border-gray-700 rounded">
        {hasHeader && header.length > 0 && (
          <thead>
            <tr className="bg-gray-50 dark:bg-gray-800">
              {header.map((cell, i) => (
                <th key={i} className="px-3 py-1 text-left font-semibold text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700 whitespace-nowrap">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {(hasHeader ? body : rows).map((row, ri) => (
            <tr key={ri} className="border-b last:border-b-0 border-gray-100 dark:border-gray-800">
              {row.map((cell, ci) => (
                <td key={ci} className="px-3 py-1 text-gray-700 dark:text-gray-300 whitespace-nowrap">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DocStringBlock({
  content,
  mediaType,
}: {
  content: string;
  mediaType?: string;
}) {
  return (
    <div className="mt-1 mb-1 ml-6 rounded border border-indigo-200 dark:border-indigo-800/50 bg-indigo-50/60 dark:bg-indigo-900/10">
      {mediaType && (
        <div className="px-3 py-1 border-b border-indigo-200 dark:border-indigo-800/50 text-[10px] uppercase tracking-wide text-indigo-600 dark:text-indigo-400 font-semibold">
          {mediaType}
        </div>
      )}
      <pre className="px-3 py-2 text-xs font-mono text-gray-700 dark:text-gray-300 whitespace-pre-wrap overflow-x-auto">
        {content}
      </pre>
    </div>
  );
}

function StepsView({ steps }: { steps: ExpandedStep[] }) {
  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 px-4 py-3 bg-white dark:bg-gray-900 space-y-0.5">
      {steps.map((s, i) =>
        s.isMissing ? (
          <div key={i}>
            <div className="font-mono text-sm leading-6 pl-1 text-amber-600 dark:text-amber-400 italic opacity-70">
              {colorizeStep(s.text)}
            </div>
          </div>
        ) : (
          <div key={i}>
            <div className="font-mono text-sm leading-6 pl-1">
              {colorizeStep(s.text)}
            </div>
            {s.table && <DataTable rows={s.table} />}
            {s.docString && (
              <DocStringBlock content={s.docString.content} mediaType={s.docString.mediaType} />
            )}
          </div>
        )
      )}
    </div>
  );
}

function colorizeStep(step: string) {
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

function ExamplesCard({ scenarios }: { scenarios: CompiledScenario[] }) {
  if (scenarios.length === 0) return null;
  const headers = Object.keys(scenarios[0].rowData);
  if (headers.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
        Examples
        <span className="ml-2 text-xs font-normal text-muted-foreground">
          {scenarios.length} {scenarios.length === 1 ? 'row' : 'rows'}
        </span>
      </h2>
      <div className="rounded-lg border border-border overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted border-b border-border">
              <th className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground w-8">#</th>
              {headers.map((h) => (
                <th key={h} className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground font-mono whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {scenarios.map((s, i) => (
              <tr key={i} className="hover:bg-accent/50 transition-colors">
                <td className="px-3 py-2 text-xs font-mono text-muted-foreground">{i + 1}</td>
                {headers.map((h) => (
                  <td key={h} className="px-3 py-2 text-sm font-mono text-foreground whitespace-nowrap">
                    {s.rowData[h]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ScenarioOutlineExpanded({ scenarios, embeddedMap }: { scenarios: CompiledScenario[]; embeddedMap: Map<string, string[]> }) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-300 w-fit"
        onClick={() => setExpanded((v) => !v)}
      >
        <svg
          className={`w-3.5 h-3.5 transition-transform text-gray-400 ${expanded ? 'rotate-90' : ''}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
        Expanded Scenarios
        <span className="text-xs font-normal text-gray-400 dark:text-gray-500">
          ({scenarios.length} {scenarios.length === 1 ? 'case' : 'cases'})
        </span>
      </button>

      {expanded && (
        <div className="flex flex-col gap-3">
          {scenarios.map((s, i) => {
            const steps = expandEmbeddedCalls(parseStepsWithTables(s.steps.join('\n')), embeddedMap);
            return (
              <div
                key={i}
                className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden"
              >
                {/* Scenario header */}
                <div className="flex items-center justify-between px-4 py-2 bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
                  <span className="text-sm font-medium text-gray-800 dark:text-gray-200">
                    <span className="text-gray-400 dark:text-gray-500 font-normal mr-1">#{i + 1}</span>
                    {s.title}
                  </span>
                  <div className="flex items-center gap-2">
                    {Object.entries(s.rowData).map(([k, v]) => (
                      <span key={k} className="text-xs text-gray-500 dark:text-gray-400">
                        <span className="text-gray-400 dark:text-gray-600">{k}:</span>{' '}
                        <span className="font-medium text-gray-700 dark:text-gray-300">{v}</span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Steps — same renderer as the main test case */}
                <div className="px-4 py-3">
                  <StepsView steps={steps} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function handleExport(testCase: TestCaseDetailProps['testCase']) {
  const content = injectTagsIntoContent(testCase.content || '', testCase.tags ?? []);
  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${testCase.title.replace(/[^a-z0-9_\-]/gi, '_')}.feature`;
  a.click();
  URL.revokeObjectURL(url);
}

function nearestBackground(folder: TestCase['folder']): { background: string; folderName: string } | null {
  let f = folder;
  while (f) {
    if (f.background) return { background: f.background, folderName: f.name };
    f = f.parent;
  }
  return null;
}

function SimilarPanel({ testCaseId }: { testCaseId: number }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [items, setItems] = useState<SimilarTestCase[]>([]);

  function toggle() {
    if (!open && !loaded) {
      testCasesApi.getSimilar(testCaseId, 5).then((r) => {
        setItems(r.data);
        setLoaded(true);
      }).catch(() => setLoaded(true));
    }
    setOpen((v) => !v);
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-300 w-fit"
        onClick={toggle}
      >
        <svg
          className={`w-3.5 h-3.5 transition-transform text-gray-400 ${open ? 'rotate-90' : ''}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
        Similar Test Cases
        <span className="text-xs font-normal text-purple-500 dark:text-purple-400">AI</span>
      </button>
      {open && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-gray-400 dark:text-gray-500">
            Ranked by semantic similarity — the percentage reflects how closely the Gherkin content matches this test case, based on AI embeddings of the scenario text.
          </p>
          <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
            {!loaded ? (
              <p className="px-4 py-3 text-xs text-gray-400 dark:text-gray-500">Loading…</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-3 text-xs text-gray-400 dark:text-gray-500">No similar test cases found.</p>
            ) : (
              items.map((item) => (
                <Link
                  key={item.id}
                  href={`/projects/${item.projectId}/test-cases/${item.id}`}
                  className="flex items-center gap-3 px-4 py-2.5 border-b last:border-b-0 border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
                >
                  <span className="font-mono text-xs text-gray-400 dark:text-gray-500 shrink-0">{item.refId}</span>
                  <span className="flex-1 text-sm text-gray-800 dark:text-gray-200 truncate">{item.title}</span>
                  <span
                    className="text-xs shrink-0 font-mono px-1.5 py-0.5 rounded"
                    style={{
                      background: `color-mix(in srgb, ${item.similarity >= 0.85 ? '#ef4444' : item.similarity >= 0.7 ? '#f59e0b' : '#6b7280'} 15%, transparent)`,
                      color: item.similarity >= 0.85 ? '#ef4444' : item.similarity >= 0.7 ? '#f59e0b' : '#9ca3af',
                    }}
                    title={
                      item.similarity >= 0.85
                        ? 'Very high similarity — possible duplicate'
                        : item.similarity >= 0.7
                        ? 'High similarity — overlapping coverage'
                        : 'Moderate similarity'
                    }
                  >
                    {Math.round(item.similarity * 100)}%
                  </span>
                </Link>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const EXECUTION_STATUS_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  not_executed: { bg: 'bg-gray-100 dark:bg-gray-800', text: 'text-gray-500 dark:text-gray-400', label: 'Not run' },
  passed: { bg: 'bg-green-100 dark:bg-green-900/30', text: 'text-green-700 dark:text-green-400', label: 'Passed' },
  failed: { bg: 'bg-red-100 dark:bg-red-900/30', text: 'text-red-700 dark:text-red-400', label: 'Failed' },
  skipped: { bg: 'bg-yellow-100 dark:bg-yellow-900/30', text: 'text-yellow-700 dark:text-yellow-400', label: 'Skipped' },
  error: { bg: 'bg-orange-100 dark:bg-orange-900/30', text: 'text-orange-700 dark:text-orange-400', label: 'Error' },
  other: { bg: 'bg-gray-100 dark:bg-gray-800', text: 'text-gray-500 dark:text-gray-400', label: 'Other' },
};

const RUN_STATUS_DOT: Record<string, string> = {
  not_started: 'bg-gray-400',
  in_progress: 'bg-blue-500',
  completed: 'bg-green-500',
};

type TestRunRef = { id: number; name: string; status: string; executionStatus: string; createdAt: string };

type AuditChange = { old: unknown; new: unknown };

function formatAuditValue(value: unknown): string {
  if (value === null || value === undefined) return 'empty';
  if (typeof value === 'string') return value.trim() ? value : 'empty';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return 'empty';
    return value
      .map((item) => formatAuditValue(item))
      .join(', ');
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

function getChangeLabel(key: string, change: AuditChange): string {
  switch (key) {
    case 'title':
      return `Title: ${formatAuditValue(change.old)} -> ${formatAuditValue(change.new)}`;
    case 'content':
      return 'Scenario content changed, including any Scenario Outline examples';
    case 'priority':
      return `Priority: ${formatAuditValue(change.old)} -> ${formatAuditValue(change.new)}`;
    case 'status':
      return `Status: ${formatAuditValue(change.old)} -> ${formatAuditValue(change.new)}`;
    case 'folderId':
      return `Folder changed: ${formatAuditValue(change.old)} -> ${formatAuditValue(change.new)}`;
    case 'tags':
      return `Tags: ${formatAuditValue(change.old)} -> ${formatAuditValue(change.new)}`;
    case 'metadata':
      return `Metadata: ${formatAuditValue(change.old)} -> ${formatAuditValue(change.new)}`;
    case 'isEmbedded':
      return `Reusable scenario: ${formatAuditValue(change.old)} -> ${formatAuditValue(change.new)}`;
    default:
      return `${key}: ${formatAuditValue(change.old)} -> ${formatAuditValue(change.new)}`;
  }
}

function getActorName(log: AuditLogEntry): string {
  return log.actor?.name || log.actor?.email || log.actorSub || 'Unknown user';
}

function AuditHistoryPanel({ logs }: { logs: AuditLogEntry[] }) {
  if (logs.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Audit History</h2>
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
        {logs.map((log) => {
          const changes = (log.diff?.changes ?? {}) as Record<string, AuditChange>;
          const entries = Object.entries(changes);
          const summary =
            log.action === 'created'
              ? ['Test case created']
              : log.action === 'deleted'
              ? ['Test case deleted']
              : entries.length > 0
              ? entries.map(([key, change]) => getChangeLabel(key, change))
              : ['Updated'];

          return (
            <div
              key={log.id}
              className="px-4 py-3 border-b last:border-b-0 border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900"
            >
              <div className="flex items-center justify-between gap-3 mb-2">
                <div className="text-sm text-gray-800 dark:text-gray-200">
                  <span className="font-medium">{getActorName(log)}</span>
                  <span className="text-gray-400 dark:text-gray-500"> · {log.action}</span>
                </div>
                <span className="text-xs text-gray-400 dark:text-gray-500 shrink-0">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                {summary.map((item, index) => (
                  <p key={index} className="text-sm text-gray-600 dark:text-gray-400">
                    {item}
                  </p>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TestRunsPanel({ testCaseId, projectId }: { testCaseId: number; projectId: number }) {
  const [runs, setRuns] = useState<TestRunRef[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    testRunsApi.listByTestCase(testCaseId)
      .then((r) => setRuns(r.data))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [testCaseId]);

  if (loaded && runs.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Test Run History</h2>
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
        {!loaded ? (
          <p className="px-4 py-3 text-xs text-gray-400 dark:text-gray-500">Loading…</p>
        ) : (
          runs.map((run) => {
            const exec = EXECUTION_STATUS_STYLES[run.executionStatus] ?? EXECUTION_STATUS_STYLES.other;
            const dotClass = RUN_STATUS_DOT[run.status] ?? 'bg-gray-400';
            return (
              <Link
                key={run.id}
                href={`/projects/${projectId}/test-runs/${run.id}`}
                className="flex items-center gap-3 px-4 py-2.5 border-b last:border-b-0 border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
              >
                {/* Run status dot */}
                <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
                {/* Run name */}
                <span className="flex-1 text-sm text-gray-800 dark:text-gray-200 truncate">{run.name}</span>
                {/* Executed at */}
                <span className="text-xs text-gray-400 dark:text-gray-500 shrink-0">
                  {new Date(run.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
                {/* Execution status badge */}
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full shrink-0 ${exec.bg} ${exec.text}`}>
                  {exec.label}
                </span>
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}

// ─── Field display helpers ────────────────────────────────────────────────────

const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  status: 'Status',
  priority: 'Priority',
  content: 'Steps',
  folderId: 'Folder',
  isEmbedded: 'Reusable',
  tags: 'Tags',
};

function formatFieldValue(field: string, value: any): string {
  if (value === null || value === undefined) return '—';
  if (field === 'content') return '(Gherkin updated)';
  if (field === 'isEmbedded') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length > 0 ? value.join(', ') : '(none)';
  return String(value);
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

// ─── Diff utilities ───────────────────────────────────────────────────────────

type DiffLine = { type: 'same' | 'add' | 'remove'; line: string };
type DiffEntry = DiffLine | { type: 'ellipsis'; count: number };

function diffLines(oldStr: string, newStr: string): DiffLine[] {
  const a = (oldStr ?? '').split('\n');
  const b = (newStr ?? '').split('\n');
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  const result: DiffLine[] = [];
  let i = m, j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      result.unshift({ type: 'same', line: a[i - 1] }); i--; j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      result.unshift({ type: 'add', line: b[j - 1] }); j--;
    } else {
      result.unshift({ type: 'remove', line: a[i - 1] }); i--;
    }
  }
  return result;
}

const CONTEXT_LINES = 2;

function collapseContext(diff: DiffLine[]): DiffEntry[] {
  const keep = new Set<number>();
  diff.forEach((d, i) => {
    if (d.type !== 'same') {
      for (let k = i - CONTEXT_LINES; k <= i + CONTEXT_LINES; k++)
        if (k >= 0 && k < diff.length) keep.add(k);
    }
  });
  const out: DiffEntry[] = [];
  let i = 0;
  while (i < diff.length) {
    if (keep.has(i)) { out.push(diff[i]); i++; }
    else {
      let count = 0;
      while (i < diff.length && !keep.has(i)) { count++; i++; }
      out.push({ type: 'ellipsis', count });
    }
  }
  return out;
}

function ContentDiff({ oldVal, newVal }: { oldVal: string; newVal: string }) {
  const [open, setOpen] = useState(false);
  const diff = useMemo(() => diffLines(oldVal, newVal), [oldVal, newVal]);
  const addCount = diff.filter((d) => d.type === 'add').length;
  const removeCount = diff.filter((d) => d.type === 'remove').length;
  const hasChanges = addCount > 0 || removeCount > 0;

  if (!hasChanges) return <span className="ml-1.5 text-xs text-muted-foreground italic">no changes detected</span>;

  return (
    <div className="mt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        <svg className={`w-3 h-3 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
        <span className="font-mono text-green-600 dark:text-green-400">+{addCount}</span>
        <span className="font-mono text-red-500 dark:text-red-400">-{removeCount}</span>
        <span>lines — click to {open ? 'collapse' : 'expand'}</span>
      </button>

      {open && (
        <div className="mt-1.5 rounded-md border border-border overflow-x-auto font-mono text-xs leading-5">
          {collapseContext(diff).map((entry, idx) => {
            if (entry.type === 'ellipsis') {
              return (
                <div key={idx} className="px-3 py-px bg-muted/50 text-muted-foreground text-center select-none">
                  ··· {entry.count} unchanged line{entry.count !== 1 ? 's' : ''}
                </div>
              );
            }
            const { type, line } = entry as DiffLine;
            return (
              <div key={idx} className={`flex px-2 py-px whitespace-pre ${
                type === 'add' ? 'bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-300' :
                type === 'remove' ? 'bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-300' :
                'bg-background text-muted-foreground'
              }`}>
                <span className="w-4 shrink-0 text-center select-none opacity-50">
                  {type === 'add' ? '+' : type === 'remove' ? '-' : ' '}
                </span>
                <span className="ml-1">{line || ' '}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── ChangeHistoryPanel ───────────────────────────────────────────────────────

function ChangeHistoryPanel({ testCaseId, projectId }: { testCaseId: number; projectId: number }) {
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    auditLogsApi
      .listForEntity(projectId, 'TestCase', testCaseId, 5)
      .then((r) => setEntries(r.data))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [testCaseId, projectId]);

  if (loaded && entries.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Change History</h2>
      <div className="rounded-lg border border-border overflow-hidden divide-y divide-border">
        {!loaded ? (
          <p className="px-4 py-3 text-xs text-muted-foreground">Loading…</p>
        ) : (
          entries.map((entry) => {
            const actor = entry.actor?.name ?? entry.actorSub ?? 'System';
            const changes = entry.diff?.changes as Record<string, { old: any; new: any }> | undefined;
            const changedFields = changes ? Object.keys(changes).filter((k) => k in FIELD_LABELS) : [];

            return (
              <div key={entry.id} className="px-4 py-3 flex gap-3">
                {/* Action icon */}
                <div className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  entry.action === 'created'
                    ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                    : entry.action === 'deleted'
                    ? 'bg-destructive/10 text-destructive'
                    : 'bg-muted text-muted-foreground'
                }`}>
                  {entry.action === 'created' ? '+' : entry.action === 'deleted' ? '×' : '~'}
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  {/* Header row */}
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm text-foreground font-medium truncate">{actor}</span>
                    <span
                      className="text-xs text-muted-foreground shrink-0"
                      title={new Date(entry.createdAt).toLocaleString()}
                    >
                      {timeAgo(entry.createdAt)}
                    </span>
                  </div>

                  {/* Action label */}
                  {entry.action === 'created' && (
                    <p className="text-xs text-muted-foreground">Created test case</p>
                  )}
                  {entry.action === 'deleted' && (
                    <p className="text-xs text-destructive">Deleted test case</p>
                  )}

                  {/* Changed fields */}
                  {entry.action === 'updated' && changedFields.length > 0 && (
                    <div className="space-y-1.5 pt-0.5">
                      {changedFields.map((field) => {
                        const change = changes![field];
                        return (
                          <div key={field} className="text-xs">
                            <span className="font-medium text-muted-foreground">{FIELD_LABELS[field]}</span>
                            {field === 'content' ? (
                              <ContentDiff oldVal={change.old ?? ''} newVal={change.new ?? ''} />
                            ) : (
                              <span className="ml-1.5 space-x-1">
                                <span className="line-through text-muted-foreground/70 font-mono">
                                  {formatFieldValue(field, change.old)}
                                </span>
                                <span className="text-muted-foreground">→</span>
                                <span className="font-mono text-foreground">
                                  {formatFieldValue(field, change.new)}
                                </span>
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {entry.action === 'updated' && changedFields.length === 0 && (
                    <p className="text-xs text-muted-foreground italic">Minor update</p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default function TestCaseDetail({ testCase, projectId }: TestCaseDetailProps) {
  const compiledScenarios = testCase.content ? compileScenarioOutline(testCase.content) : null;
  const inheritedBackground = nearestBackground(testCase.folder ?? null);
  const ref = testCase.refId ?? `TC-${testCase.id}`;
  const [copied, setCopied] = useState(false);
  const [embeddedMap, setEmbeddedMap] = useState<Map<string, string[]>>(new Map());
  const [actors, setActors] = useState<EntityActors | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const openModal = useAppStore((s) => s.openModal);

  useEffect(() => {
    testCasesApi.listEmbedded(projectId).then((r) => {
      setEmbeddedMap(new Map(r.data.map((es) => [es.title.toLowerCase(), parseSteps(es.content)])));
    });
  }, [projectId]);

  useEffect(() => {
    auditLogsApi.getEntityActors(projectId, 'TestCase', testCase.id).then((r) => setActors(r.data)).catch(() => {});
  }, [projectId, testCase.id]);

  useEffect(() => {
    auditLogsApi.listByEntity(projectId, 'TestCase', testCase.id)
      .then((r) => setAuditLogs(r.data))
      .catch(() => {});
  }, [projectId, testCase.id]);

  const rawSteps = testCase.content ? parseStepsWithTables(testCase.content) : [];
  const expandedSteps = expandEmbeddedCalls(rawSteps, embeddedMap);

  const copyRef = useCallback(() => {
    navigator.clipboard.writeText(ref);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, [ref]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">{testCase.title}</h1>
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            <button
              type="button"
              onClick={copyRef}
              title="Copy reference ID"
              className="inline-flex items-center gap-1.5 font-mono text-xs px-2 py-0.5 rounded border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
            >
              {ref}
              {copied ? (
                <svg className="w-3 h-3 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
              ) : (
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              )}
            </button>
            <Badge label={testCase.status} color={STATUS_COLORS[testCase.status]} />
            <Badge label={testCase.priority} color={PRIORITY_COLORS[testCase.priority]} />
            {testCase.isEmbedded && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400 border border-violet-200 dark:border-violet-800">
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                Reusable
              </span>
            )}
            {testCase.folder && (
              <span className="text-sm text-gray-500 dark:text-gray-400">in {testCase.folder.name}</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => handleExport(testCase)}>
            Export .feature
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => openModal('move-item', { itemType: 'test-case', itemId: testCase.id, projectId })}
          >
            Move
          </Button>
          <Link href={`/projects/${projectId}/test-cases/${testCase.id}/edit`}>
            <Button variant="secondary" size="sm">Edit</Button>
          </Link>
        </div>
      </div>

      {testCase.tags?.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {testCase.tags.map((tag) => (
            <Badge key={tag.id} label={tag.name} color={tag.color} />
          ))}
        </div>
      )}

      {inheritedBackground && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Background</h2>
            <span className="text-xs text-gray-400 dark:text-gray-500">from {inheritedBackground.folderName}</span>
          </div>
          <pre className="text-sm font-mono bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/40 rounded-lg px-4 py-3 text-gray-800 dark:text-gray-200 whitespace-pre-wrap overflow-x-auto">
            {inheritedBackground.background}
          </pre>
        </div>
      )}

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

      {compiledScenarios && compiledScenarios.length > 0 && (
        <ExamplesCard scenarios={compiledScenarios} />
      )}

      {compiledScenarios && compiledScenarios.length > 0 && (
        <ScenarioOutlineExpanded scenarios={compiledScenarios} embeddedMap={embeddedMap} />
      )}

      {testCase.metadata?.length > 0 && (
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
              {testCase.metadata.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-2 text-gray-700 dark:text-gray-300 font-medium">{m.key}</td>
                  <td className="px-4 py-2 text-gray-600 dark:text-gray-400">{m.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AuditHistoryPanel logs={auditLogs} />

      <SimilarPanel testCaseId={testCase.id} />

      <TestRunsPanel testCaseId={testCase.id} projectId={projectId} />

      <ChangeHistoryPanel testCaseId={testCase.id} projectId={projectId} />

      <div className="text-xs text-gray-400 dark:text-gray-500 border-t border-gray-100 dark:border-gray-800 pt-4 flex flex-col gap-1">
        <span>
          Created: {new Date(testCase.createdAt).toLocaleString()}
          {actors?.createdBy && (
            <> · by <span className="text-gray-500 dark:text-gray-400">{actors.createdBy.name}</span></>
          )}
        </span>
        <span>
          Updated: {new Date(testCase.updatedAt).toLocaleString()}
          {actors?.updatedBy && (
            <> · by <span className="text-gray-500 dark:text-gray-400">{actors.updatedBy.name}</span></>
          )}
        </span>
      </div>
    </div>
  );
}

