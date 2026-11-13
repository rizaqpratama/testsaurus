'use client';

import Link from 'next/link';
import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { EllipsisVertical } from 'lucide-react';
import type { TestCase } from '@/types';
import Badge from '@/components/ui/Badge';
import ColorBadge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import { injectTagsIntoContent, compileScenarioOutline, colorizeStep as colorizeStepData, parseSteps, parseStepsWithTables, expandEmbeddedCalls, validateGherkinContent } from '@/lib/gherkin';
import type { CompiledScenario, ExpandedStep } from '@/lib/gherkin';
import { testCasesApi } from '@/lib/api/test-cases';
import type { SimilarTestCase } from '@/lib/api/test-cases';
import { auditLogsApi } from '@/lib/api/audit-logs';
import type { AuditLogEntry, EntityActors } from '@/lib/api/audit-logs';
import { testRunsApi } from '@/lib/api/test-runs';
import { useAppStore } from '@/store';
import { Scope } from '@/lib/scopes';
import { useHasScope } from '@/lib/useProjectScope';
import AddToTestRunDialog from './AddToTestRunDialog';
import type { DuplicateTestCasePayload } from './DuplicateTestCaseModal';

const STATUS_COLORS: Record<string, string> = {
  draft: '#c08532',
  active: '#1f8a65',
  deprecated: '#cf2d56',
};

const PRIORITY_COLORS: Record<string, string> = {
  low: '#a09e96',
  medium: '#c08532',
  high: '#c08532',
  critical: '#cf2d56',
};

const AUTOMATION_COVERAGE_LABELS: Record<string, string> = {
  manual: 'Manual',
  auto: 'Auto',
  modified: 'Modified',
  stale: 'Stale',
  skipped: 'Skipped',
  other: 'Other',
};

const AUTOMATION_COVERAGE_COLORS: Record<string, string> = {
  manual: '#c08532',
  auto: '#1f8a65',
  modified: '#f54e00',
  stale: '#c45c26',
  skipped: '#a09e96',
  other: '#8d8a7d',
};

interface TestCaseDetailProps {
  testCase: TestCase;
  projectId: number;
  /** Split view: primary "Go" button + kebab menu instead of the flat action row. */
  inSplitView?: boolean;
}

// ─── Syntax highlight helpers ─────────────────────────────────────────────────

// Tailwind must scan these classes in JSX — do NOT move to a plain TS file.
const KEYWORD_COLOR: Record<string, string> = {
  given: 'text-[#2d6a4f] dark:text-[#9fc9a2]',
  when:  'text-[#9a6700] dark:text-[#dfa88f]',
  then:  'text-[#1a65a8] dark:text-[#9fbbe0]',
  and:   'text-[#6741d9] dark:text-[#c0a8dd]',
  but:   'text-[#cf2d56] dark:text-[#cf2d56]',
};

/** Highlights quoted strings and <parameters> within step text. */
function highlightText(text: string) {
  const parts = text.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|<[^>]+>)/g);
  return (
    <>
      {parts.map((part, i) => {
        if ((part.startsWith('"') && part.endsWith('"')) || (part.startsWith("'") && part.endsWith("'"))) {
          return <span key={i} className="text-[#c08532]">{part}</span>;
        }
        if (part.startsWith('<') && part.endsWith('>')) {
          return <span key={i} className="text-[#f54e00]">{part}</span>;
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

/** Renders a step line with keyword colour + string/param highlighting. */
function colorizeStep(step: string) {
  const { keyword, rest, indent } = colorizeStepData(step);
  if (!keyword) return <span className="text-[var(--foreground)]">{highlightText(step)}</span>;
  const kwColor = KEYWORD_COLOR[keyword.toLowerCase()] ?? 'text-[var(--foreground)]';
  return (
    <>
      <span className="select-none">{indent}</span>
      <span className={`font-bold ${kwColor}`}>{keyword}</span>
      {' '}
      <span className="text-[var(--foreground)]">{highlightText(rest)}</span>
    </>
  );
}

/** Renders a single Gherkin line with full syntax colouring. */
function renderGherkinLine(line: string, i: number, lineNumber: number) {
  const trimmed = line.trim();

  if (trimmed === '') return <div key={i} className="h-3" />;

  // Comment
  if (trimmed.startsWith('#')) {
    return (
      <div key={i} className="font-mono text-sm leading-6 text-[rgba(38,37,30,0.4)] dark:text-[rgba(242,241,237,0.4)] italic flex gap-3">
        <span className="w-6 text-right select-none text-[rgba(38,37,30,0.25)] dark:text-[rgba(242,241,237,0.25)] shrink-0">{lineNumber}</span>
        <span className="flex-1">{line}</span>
      </div>
    );
  }

  // Tags
  if (trimmed.startsWith('@')) {
    return (
      <div key={i} className="font-mono text-sm leading-6 flex gap-3">
        <span className="w-6 text-right select-none text-[rgba(38,37,30,0.25)] dark:text-[rgba(242,241,237,0.25)] shrink-0">{lineNumber}</span>
        <span className="flex-1">
          {trimmed.split(/\s+/).map((t, ti) => (
            <span key={ti} className={t.startsWith('@') ? 'text-[#f54e00] mr-1.5' : 'text-[var(--muted-foreground)] mr-1.5'}>
              {t}
            </span>
          ))}
        </span>
      </div>
    );
  }

  // Block keywords (Feature:, Scenario:, Background:, Examples:, Rule:)
  if (/^\s*(Feature|Background|Scenario Outline Template|Scenario Outline|Scenario|Example|Examples|Rule)\s*:/i.test(line)) {
    const colonIdx = line.indexOf(':');
    const kw = line.slice(0, colonIdx + 1);
    const rest = line.slice(colonIdx + 1);
    return (
      <div key={i} className="font-mono text-sm leading-6 flex gap-3">
        <span className="w-6 text-right select-none text-[rgba(38,37,30,0.25)] dark:text-[rgba(242,241,237,0.25)] shrink-0">{lineNumber}</span>
        <span className="flex-1">
          <span className="font-bold text-[var(--foreground)]">{kw}</span>
          <span className="text-[var(--foreground)]">{rest}</span>
        </span>
      </div>
    );
  }

  // Step lines
  if (/^\s*(Given|When|Then|And|But)\s+/i.test(line)) {
    return (
      <div key={i} className="font-mono text-sm leading-6 pl-1 flex gap-3">
        <span className="w-6 text-right select-none text-[rgba(38,37,30,0.25)] dark:text-[rgba(242,241,237,0.25)] shrink-0">{lineNumber}</span>
        <span className="flex-1">{colorizeStep(line)}</span>
      </div>
    );
  }

  // Table rows — muted pipes, normal cell text
  if (trimmed.startsWith('|')) {
    const raw = trimmed.split('|');
    const cells = raw.slice(1, raw.length - 1);
    return (
      <div key={i} className="font-mono text-sm leading-6 flex gap-3">
        <span className="w-6 text-right select-none text-[rgba(38,37,30,0.25)] dark:text-[rgba(242,241,237,0.25)] shrink-0">{lineNumber}</span>
        <span className="flex-1">
          <span className="text-[rgba(38,37,30,0.35)] dark:text-[rgba(242,241,237,0.35)]">|</span>
          {cells.map((cell, ci) => (
            <span key={ci}>
              <span className="text-[var(--foreground)] px-2">{cell}</span>
              <span className="text-[rgba(38,37,30,0.35)] dark:text-[rgba(242,241,237,0.35)]">|</span>
            </span>
          ))}
        </span>
      </div>
    );
  }

  // Docstring delimiters
  if (trimmed.startsWith('"""') || trimmed.startsWith('```')) {
    return (
      <div key={i} className="font-mono text-sm leading-6 text-[#c08532] flex gap-3">
        <span className="w-6 text-right select-none text-[rgba(38,37,30,0.25)] dark:text-[rgba(242,241,237,0.25)] shrink-0">{lineNumber}</span>
        <span className="flex-1">{line}</span>
      </div>
    );
  }

  // Description / fallback
  return (
    <div key={i} className="font-mono text-sm leading-6 text-[var(--muted-foreground)] flex gap-3">
      <span className="w-6 text-right select-none text-[rgba(38,37,30,0.25)] dark:text-[rgba(242,241,237,0.25)] shrink-0">{lineNumber}</span>
      <span className="flex-1">{line}</span>
    </div>
  );
}

/** Full Gherkin block renderer — used for Background and any raw content display. */
function GherkinBlock({ content, className }: { content: string; className?: string }) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-card px-4 py-3 overflow-x-auto">
      {content.split('\n').map((line, i) => renderGherkinLine(line, i, i + 1))}
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function DataTable({ rows }: { rows: string[][] }) {
  if (rows.length === 0) return null;
  const hasHeader = rows.length > 1;
  const [header, ...body] = hasHeader ? rows : [[], ...rows];
  return (
    <div className="mt-1 mb-1 ml-6 overflow-x-auto">
      <table className="text-xs font-mono border border-[var(--border)] rounded">
        {hasHeader && header.length > 0 && (
          <thead>
            <tr className="bg-[var(--surface-500)] dark:bg-[var(--surface-300)]">
              {header.map((cell, i) => (
                <th key={i} className="px-3 py-1 text-left font-semibold text-[var(--muted-foreground)] border-b border-[var(--border)] whitespace-nowrap">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {(hasHeader ? body : rows).map((row, ri) => (
            <tr key={ri} className="border-b last:border-b-0 border-[var(--border)]">
              {row.map((cell, ci) => (
                <td key={ci} className="px-3 py-1 text-[var(--foreground)] whitespace-nowrap">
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

function DocStringBlock({ content, mediaType }: { content: string; mediaType?: string }) {
  return (
    <div className="mt-1 mb-1 ml-6 rounded border border-[var(--border)] bg-[var(--surface-200)] dark:bg-[var(--surface-300)]">
      {mediaType && (
        <div className="px-3 py-1 border-b border-[var(--border)] text-[var(--caption)] font-semibold text-[var(--primary)]">
          {mediaType}
        </div>
      )}
      <pre className="px-3 py-2 text-xs font-mono text-[var(--foreground)] whitespace-pre-wrap overflow-x-auto">
        {content}
      </pre>
    </div>
  );
}

function StepsView({ steps }: { steps: ExpandedStep[] }) {
  return (
    <div className="rounded-lg border border-[var(--border)] px-4 py-3 bg-card space-y-0.5">
      {steps.map((s, i) =>
        s.isMissing ? (
          <div key={i}>
            <div className="font-mono text-sm leading-6 pl-1 text-[#c08532] italic opacity-70 flex gap-3">
              <span className="w-6 text-right select-none text-[rgba(38,37,30,0.25)] dark:text-[rgba(242,241,237,0.25)] shrink-0">{i + 1}</span>
              <span className="flex-1">{colorizeStep(s.text)}</span>
            </div>
          </div>
        ) : (
          <div key={i}>
            <div className="font-mono text-sm leading-6 pl-1 flex gap-3">
              <span className="w-6 text-right select-none text-[rgba(38,37,30,0.25)] dark:text-[rgba(242,241,237,0.25)] shrink-0">{i + 1}</span>
              <span className="flex-1">{colorizeStep(s.text)}</span>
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

function ExamplesCard({ scenarios }: { scenarios: CompiledScenario[] }) {
  if (scenarios.length === 0) return null;
  const headers = Object.keys(scenarios[0].rowData);
  if (headers.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-[var(--foreground)]">
        Examples
        <span className="ml-2 text-xs font-normal text-[var(--muted-foreground)]">
          {scenarios.length} {scenarios.length === 1 ? 'row' : 'rows'}
        </span>
      </h2>
      <div className="rounded-lg border border-[var(--border)] overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[var(--surface-500)] dark:bg-[var(--surface-300)] border-b border-[var(--border)]">
              <th className="px-3 py-2 text-left text-xs font-semibold text-[var(--muted-foreground)] w-8">#</th>
              {headers.map((h) => (
                <th key={h} className="px-3 py-2 text-left text-xs font-semibold text-[var(--muted-foreground)] font-mono whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {scenarios.map((s, i) => (
              <tr key={i} className="hover:bg-[var(--surface-200)] transition-colors">
                <td className="px-3 py-2 text-xs font-mono text-[var(--muted-foreground)]">{i + 1}</td>
                {headers.map((h) => (
                  <td key={h} className="px-3 py-2 text-sm font-mono text-[var(--foreground)] whitespace-nowrap">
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
        className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)] w-fit"
        onClick={() => setExpanded((v) => !v)}
      >
        <svg
          className={`w-3.5 h-3.5 transition-transform text-[var(--muted-foreground)] ${expanded ? 'rotate-90' : ''}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
        Expanded Scenarios
        <span className="text-xs font-normal text-[var(--muted-foreground)]">
          ({scenarios.length} {scenarios.length === 1 ? 'case' : 'cases'})
        </span>
      </button>

      {expanded && (
        <div className="flex flex-col gap-3">
          {scenarios.map((s, i) => {
            const steps = expandEmbeddedCalls(parseStepsWithTables(s.steps.join('\n')), embeddedMap);
            return (
              <div key={i} className="rounded-lg border border-[var(--border)] overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2 bg-[var(--surface-500)] dark:bg-[var(--surface-300)] border-b border-[var(--border)]">
                  <span className="text-sm font-medium text-[var(--foreground)]">
                    <span className="text-[var(--muted-foreground)] font-normal mr-1">#{i}</span>
                    {s.title}
                  </span>
                  <div className="flex items-center gap-3">
                    {Object.entries(s.rowData).map(([k, v]) => (
                      <span key={k} className="text-xs text-[var(--muted-foreground)]">
                        <span className="opacity-60">{k}:</span>{' '}
                        <span className="font-medium text-[var(--foreground)]">{v}</span>
                      </span>
                    ))}
                  </div>
                </div>
                <div className="px-4 py-3 bg-card">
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
        className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)] w-fit"
        onClick={toggle}
      >
        <svg
          className={`w-3.5 h-3.5 transition-transform text-[var(--muted-foreground)] ${open ? 'rotate-90' : ''}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
        Similar Test Cases
        <span className="text-xs font-normal text-[#c0a8dd]">AI</span>
      </button>
      {open && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-[var(--muted-foreground)]">
            Ranked by semantic similarity — the percentage reflects how closely the Gherkin content matches this test case, based on AI embeddings of the scenario text.
          </p>
          <div className="rounded-lg border border-[var(--border)] overflow-hidden">
            {!loaded ? (
              <p className="px-4 py-3 text-xs text-[var(--muted-foreground)]">Loading…</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-3 text-xs text-[var(--muted-foreground)]">No similar test cases found.</p>
            ) : (
              items.map((item) => (
                <Link
                  key={item.id}
                  href={`/projects/${item.projectId}/test-cases/${item.id}`}
                  className="flex items-center gap-3 px-4 py-2.5 border-b last:border-b-0 border-[var(--border)] hover:bg-[var(--surface-200)] transition-colors"
                >
                  <span className="font-mono text-xs text-[var(--muted-foreground)] shrink-0">{item.refId}</span>
                  <span className="flex-1 text-sm text-[var(--foreground)] truncate">{item.title}</span>
                  <span
                    className="text-xs shrink-0 font-mono px-1.5 py-0.5 rounded"
                    style={{
                      background: `color-mix(in srgb, ${item.similarity >= 0.85 ? '#cf2d56' : item.similarity >= 0.7 ? '#c08532' : 'rgba(38,37,30,0.4)'} 12%, transparent)`,
                      color: item.similarity >= 0.85 ? '#cf2d56' : item.similarity >= 0.7 ? '#c08532' : 'rgba(38,37,30,0.45)',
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
  not_executed: { bg: 'bg-[var(--surface-300)]', text: 'text-[var(--muted-foreground)]', label: 'Not run' },
  passed:       { bg: 'bg-[#1f8a65]/10',         text: 'text-[#1f8a65]',                 label: 'Passed' },
  failed:       { bg: 'bg-[#cf2d56]/10',         text: 'text-[#cf2d56]',                 label: 'Failed' },
  skipped:      { bg: 'bg-[#c08532]/10',         text: 'text-[#c08532]',                 label: 'Skipped' },
  error:        { bg: 'bg-[#f54e00]/10',         text: 'text-[#f54e00]',                 label: 'Error' },
  other:        { bg: 'bg-[var(--surface-300)]', text: 'text-[var(--muted-foreground)]', label: 'Other' },
};

const RUN_STATUS_DOT: Record<string, string> = {
  not_started: 'bg-[var(--muted-foreground)]',
  in_progress: 'bg-[#9fbbe0]',
  completed:   'bg-[#1f8a65]',
};

type TestRunRef = { id: number; name: string; status: string; executionStatus: string; createdAt: string };

function TestRunsPanel({ testCaseId, projectId, refreshKey = 0 }: { testCaseId: number; projectId: number; refreshKey?: number }) {
  const [runs, setRuns] = useState<TestRunRef[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    testRunsApi.listByTestCase(testCaseId)
      .then((r) => setRuns(r.data))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [testCaseId, refreshKey]);

  if (loaded && runs.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-[var(--foreground)]">Test Run History</h2>
      <div className="rounded-lg border border-[var(--border)] overflow-hidden">
        {!loaded ? (
          <p className="px-4 py-3 text-xs text-[var(--muted-foreground)]">Loading…</p>
        ) : (
          runs.map((run) => {
            const exec = EXECUTION_STATUS_STYLES[run.executionStatus] ?? EXECUTION_STATUS_STYLES.other;
            const dotClass = RUN_STATUS_DOT[run.status] ?? 'bg-[var(--muted-foreground)]';
            return (
              <Link
                key={run.id}
                href={`/projects/${projectId}/test-runs/${run.id}`}
                className="flex items-center gap-3 px-4 py-2.5 border-b last:border-b-0 border-[var(--border)] hover:bg-[var(--surface-200)] transition-colors"
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
                <span className="flex-1 text-sm text-[var(--foreground)] truncate">{run.name}</span>
                <span className="text-xs text-[var(--muted-foreground)] shrink-0">
                  {new Date(run.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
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
  description: 'Description',
  status: 'Status',
  priority: 'Priority',
  automationTestCoverage: 'Automation coverage',
  content: 'Steps',
  folderId: 'Folder',
  isEmbedded: 'Reusable',
  tags: 'Tags',
};

function formatFieldValue(field: string, value: any): string {
  if (value === null || value === undefined) return '—';
  if (field === 'content') return '(Gherkin updated)';
  if (field === 'automationTestCoverage') {
    return AUTOMATION_COVERAGE_LABELS[String(value)] ?? String(value);
  }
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

  if (!hasChanges) return <span className="ml-1.5 text-xs text-[var(--muted-foreground)] italic">no changes detected</span>;

  return (
    <div className="mt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"
      >
        <svg className={`w-3 h-3 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
        <span className="font-mono text-[#1f8a65]">+{addCount}</span>
        <span className="font-mono text-[#cf2d56]">-{removeCount}</span>
        <span>lines — click to {open ? 'collapse' : 'expand'}</span>
      </button>

      {open && (
        <div className="mt-1.5 rounded-md border border-[var(--border)] overflow-x-auto font-mono text-xs leading-5">
          {collapseContext(diff).map((entry, idx) => {
            if (entry.type === 'ellipsis') {
              return (
                <div key={idx} className="px-3 py-px bg-[var(--surface-200)] text-[var(--muted-foreground)] text-center select-none">
                  ··· {entry.count} unchanged line{entry.count !== 1 ? 's' : ''}
                </div>
              );
            }
            const { type, line } = entry as DiffLine;
            return (
              <div key={idx} className={`flex px-2 py-px whitespace-pre ${
                type === 'add'    ? 'bg-[#1f8a65]/8 text-[#1f8a65]' :
                type === 'remove' ? 'bg-[#cf2d56]/8 text-[#cf2d56]' :
                'bg-[var(--background)] text-[var(--muted-foreground)]'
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
  const [open, setOpen] = useState(false);

  function toggle() {
    if (!open && !loaded) {
      auditLogsApi
        .listForEntity(projectId, 'TestCase', testCaseId, 5)
        .then((r) => setEntries(r.data))
        .catch(() => {})
        .finally(() => setLoaded(true));
    }
    setOpen((v) => !v);
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)] w-fit"
        onClick={toggle}
      >
        <svg
          className={`w-3.5 h-3.5 transition-transform text-[var(--muted-foreground)] ${open ? 'rotate-90' : ''}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
        Change History
      </button>
      {open && (
        <div className="rounded-lg border border-[var(--border)] overflow-hidden divide-y divide-[var(--border)]">
          {!loaded ? (
            <p className="px-4 py-3 text-xs text-[var(--muted-foreground)]">Loading…</p>
          ) : entries.length === 0 ? (
            <p className="px-4 py-3 text-xs text-[var(--muted-foreground)]">No history found.</p>
          ) : (
            entries.map((entry) => {
              const actor = entry.actor?.name ?? entry.actorSub ?? 'System';
              const changes = entry.diff?.changes as Record<string, { old: any; new: any }> | undefined;
              const changedFields = changes ? Object.keys(changes).filter((k) => k in FIELD_LABELS) : [];
              const auditReason = typeof entry.diff?.reason === 'string' ? entry.diff.reason : null;

              return (
                <div key={entry.id} className="px-4 py-3 flex gap-3">
                  <div className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    entry.action === 'created'
                      ? 'bg-[#1f8a65]/12 text-[#1f8a65]'
                      : entry.action === 'deleted'
                      ? 'bg-[#cf2d56]/10 text-[#cf2d56]'
                      : 'bg-[var(--surface-300)] text-[var(--muted-foreground)]'
                  }`}>
                    {entry.action === 'created' ? '+' : entry.action === 'deleted' ? '×' : '~'}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm text-[var(--foreground)] font-medium truncate">{actor}</span>
                      <span
                        className="text-xs text-[var(--muted-foreground)] shrink-0"
                        title={new Date(entry.createdAt).toLocaleString()}
                      >
                        {timeAgo(entry.createdAt)}
                      </span>
                    </div>

                    {entry.action === 'created' && (
                      <p className="text-xs text-[var(--muted-foreground)]">Created test case</p>
                    )}
                    {entry.action === 'deleted' && (
                      <p className="text-xs text-[#cf2d56]">Deleted test case</p>
                    )}

                    {auditReason && (
                      <p className="text-xs text-[var(--muted-foreground)]">{auditReason}</p>
                    )}

                    {entry.action === 'updated' && changedFields.length > 0 && (
                      <div className="space-y-1.5 pt-0.5">
                        {changedFields.map((field) => {
                          const change = changes![field];
                          return (
                            <div key={field} className="text-xs">
                              <span className="font-medium text-[var(--muted-foreground)]">{FIELD_LABELS[field]}</span>
                              {field === 'content' ? (
                                <ContentDiff oldVal={change.old ?? ''} newVal={change.new ?? ''} />
                              ) : (
                                <span className="ml-1.5 space-x-1">
                                  <span className="line-through text-[var(--muted-foreground)] opacity-60 font-mono">
                                    {formatFieldValue(field, change.old)}
                                  </span>
                                  <span className="text-[var(--muted-foreground)]">→</span>
                                  <span className="font-mono text-[var(--foreground)]">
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
                      <p className="text-xs text-[var(--muted-foreground)] italic">Minor update</p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export default function TestCaseDetail({ testCase, projectId, inSplitView = false }: TestCaseDetailProps) {
  const gherkinValidationError = testCase.content ? validateGherkinContent(testCase.content) : null;
  const compiledScenarios = testCase.content && !gherkinValidationError ? compileScenarioOutline(testCase.content) : null;
  const inheritedBackground = nearestBackground(testCase.folder ?? null);
  const ref = testCase.refId ?? `TC-${testCase.id}`;
  const [copied, setCopied] = useState(false);
  const [embeddedMap, setEmbeddedMap] = useState<Map<string, string[]>>(new Map());
  const [actors, setActors] = useState<EntityActors | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [addToRunOpen, setAddToRunOpen] = useState(false);
  const [runsRefreshKey, setRunsRefreshKey] = useState(0);
  const canAddToRun = useHasScope(Scope.WRITE_TEST_RUNS) && !testCase.isEmbedded;
  const actionsRef = useRef<HTMLDivElement | null>(null);
  const openModal = useAppStore((s) => s.openModal);
  const closeSplitView = useAppStore((s) => s.closeSplitView);

  useEffect(() => {
    if (!actionsOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      if (actionsRef.current && !actionsRef.current.contains(event.target as Node)) {
        setActionsOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [actionsOpen]);

  useEffect(() => {
    testCasesApi.listEmbedded(projectId).then((r) => {
      setEmbeddedMap(new Map(r.data.map((es) => [es.title.toLowerCase(), parseSteps(es.content)])));
    });
  }, [projectId]);

  useEffect(() => {
    auditLogsApi.getEntityActors(projectId, 'TestCase', testCase.id).then((r) => setActors(r.data)).catch(() => {});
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
          <h1 className="text-xl font-bold text-[var(--foreground)]">{testCase.title}</h1>
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            <button
              type="button"
              onClick={copyRef}
              title="Copy reference ID"
              className="inline-flex items-center gap-1.5 font-mono text-xs px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-300)] text-[var(--muted-foreground)] hover:border-[var(--border-medium)] hover:text-[#f54e00] transition-colors"
            >
              {ref}
              {copied ? (
                <svg className="w-3 h-3 text-[#1f8a65]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
              ) : (
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              )}
            </button>
            <ColorBadge label={testCase.status} color={STATUS_COLORS[testCase.status]} />
            <ColorBadge
              label={AUTOMATION_COVERAGE_LABELS[testCase.automationTestCoverage] ?? 'Other'}
              color={AUTOMATION_COVERAGE_COLORS[testCase.automationTestCoverage] ?? AUTOMATION_COVERAGE_COLORS.other}
            />
            <ColorBadge label={testCase.priority} color={PRIORITY_COLORS[testCase.priority]} />
            {testCase.isEmbedded && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-[#c0a8dd]/15 text-[#6741d9] dark:text-[#c0a8dd] border border-[#c0a8dd]/30">
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                Reusable
              </span>
            )}
            {testCase.folder && (
              <span className="text-sm text-[var(--muted-foreground)]">in {testCase.folder.name}</span>
            )}
          </div>
        </div>
        {inSplitView ? (
          <div className="flex items-center gap-2">
            <Link
              href={`/projects/${projectId}/test-cases/${testCase.id}`}
              onClick={() => closeSplitView()}
            >
              <Button variant="cta" size="sm">Go</Button>
            </Link>
            <div className="relative" ref={actionsRef}>
              <Button
                variant="secondary"
                size="icon-sm"
                title="More actions"
                onClick={() => setActionsOpen((v) => !v)}
              >
                <EllipsisVertical className="size-4" />
              </Button>
              {actionsOpen && (
                <div className="absolute right-0 top-full mt-1 z-50 w-40 rounded-md border border-[var(--border)] bg-[var(--popover)] shadow-lg py-1">
                  <button
                    type="button"
                    className="w-full px-3 py-1.5 text-sm text-[var(--muted-foreground)] hover:bg-[var(--secondary)] dark:hover:bg-[var(--background)] hover:text-[var(--foreground)] text-left"
                    onClick={() => { setActionsOpen(false); handleExport(testCase); }}
                  >
                    Export .feature
                  </button>
                  <button
                    type="button"
                    className="w-full px-3 py-1.5 text-sm text-[var(--muted-foreground)] hover:bg-[var(--secondary)] dark:hover:bg-[var(--background)] hover:text-[var(--foreground)] text-left"
                    onClick={() => { setActionsOpen(false); openModal('move-item', { itemType: 'test-case', itemId: testCase.id, projectId }); }}
                  >
                    Move
                  </button>
                  <button
                    type="button"
                    className="w-full px-3 py-1.5 text-sm text-[var(--muted-foreground)] hover:bg-[var(--secondary)] dark:hover:bg-[var(--background)] hover:text-[var(--foreground)] text-left"
                    onClick={() => { setActionsOpen(false); openModal('duplicate-test-case', { testCaseId: testCase.id, projectId, title: testCase.title } satisfies DuplicateTestCasePayload); }}
                  >
                    Duplicate
                  </button>
                  {canAddToRun && (
                    <button
                      type="button"
                      className="w-full px-3 py-1.5 text-sm text-[var(--muted-foreground)] hover:bg-[var(--secondary)] dark:hover:bg-[var(--background)] hover:text-[var(--foreground)] text-left"
                      onClick={() => { setActionsOpen(false); setAddToRunOpen(true); }}
                      data-testid="add-to-test-run-menu-item"
                    >
                      Add to test run
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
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
            <Button
              variant="secondary"
              size="sm"
              onClick={() => openModal('duplicate-test-case', { testCaseId: testCase.id, projectId, title: testCase.title } satisfies DuplicateTestCasePayload)}
            >
              Duplicate
            </Button>
            {canAddToRun && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setAddToRunOpen(true)}
                data-testid="add-to-test-run-btn"
              >
                Add to test run
              </Button>
            )}
            <Link href={`/projects/${projectId}/test-cases/${testCase.id}/edit`}>
              <Button variant="secondary" size="sm">Edit</Button>
            </Link>
          </div>
        )}
      </div>

      {testCase.description && (
        <p className="text-sm text-[var(--muted-foreground)] whitespace-pre-wrap">
          {testCase.description}
        </p>
      )}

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
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Background</h2>
            <span className="text-xs text-[var(--muted-foreground)]">from {inheritedBackground.folderName}</span>
          </div>
          <GherkinBlock content={inheritedBackground.background} />
        </div>
      )}

      {gherkinValidationError && (
        <div className="rounded-md border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-4 py-3 text-sm text-[var(--destructive)]">
          {gherkinValidationError}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-[var(--foreground)]">Steps</h2>
        {expandedSteps.length > 0 ? (
          <StepsView steps={expandedSteps} />
        ) : (
          <div className="text-sm text-[var(--muted-foreground)] italic border border-[var(--border)] rounded-md px-4 py-6 text-center bg-[var(--surface-200)]">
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
          <h2 className="text-sm font-semibold text-[var(--foreground)]">Metadata</h2>
          <table className="w-full text-sm border border-[var(--border)] rounded-md overflow-hidden">
            <thead className="bg-[var(--surface-500)] dark:bg-[var(--surface-300)]">
              <tr>
                <th className="text-left px-4 py-2 text-[var(--caption)] font-semibold text-[var(--ink)]">Key</th>
                <th className="text-left px-4 py-2 text-[var(--caption)] font-semibold text-[var(--ink)]">Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {testCase.metadata.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-2 text-[var(--foreground)] font-medium">{m.key}</td>
                  <td className="px-4 py-2 text-[var(--muted-foreground)]">{m.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <SimilarPanel testCaseId={testCase.id} />

      <TestRunsPanel testCaseId={testCase.id} projectId={projectId} refreshKey={runsRefreshKey} />
      {addToRunOpen && (
        <AddToTestRunDialog
          open
          onOpenChange={setAddToRunOpen}
          testCases={[testCase]}
          projectId={projectId}
          onAdded={() => setRunsRefreshKey((key) => key + 1)}
        />
      )}

      <ChangeHistoryPanel testCaseId={testCase.id} projectId={projectId} />

      <div className="text-xs text-[var(--muted-foreground)] border-t border-[var(--border)] pt-4 flex flex-col gap-1">
        <span>
          Created: {new Date(testCase.createdAt).toLocaleString()}
          {actors?.createdBy && (
            <> · by <span className="text-[var(--foreground)]">{actors.createdBy.name}</span></>
          )}
        </span>
        <span>
          Updated: {new Date(testCase.updatedAt).toLocaleString()}
          {actors?.updatedBy && (
            <> · by <span className="text-[var(--foreground)]">{actors.updatedBy.name}</span></>
          )}
        </span>
      </div>
    </div>
  );
}
