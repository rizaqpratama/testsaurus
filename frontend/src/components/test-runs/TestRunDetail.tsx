'use client';

import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  Circle,
  CheckCircle2,
  XCircle,
  ArrowRight,
  AlertTriangle,
  MoreHorizontal,
} from 'lucide-react';
import type { TestRun, TestRunItem, TestRunArtifact, TestRunExecution, ExecutionStatus, TestRunStatus, StepStatus, StepExecutionStatus, Folder, SnapshotStep } from '@/types';
import { testRunsApi } from '@/lib/api/test-runs';
import { testCasesApi } from '@/lib/api/test-cases';
import { usersApi } from '@/lib/api/users';
import type { ProjectMember } from '@/lib/api/users';
import { parseSteps, parseStepsWithTables, colorizeStep, compileScenarioOutline, expandEmbeddedCalls, summarizeItemsExpanded, itemStatusSet } from '@/lib/gherkin';
import type { ExpandedStep } from '@/lib/gherkin';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import JiraCommentModal from './JiraCommentModal';
import AddTestCasesModal from './AddTestCasesModal';
import ExecutionHistoryPanel from './ExecutionHistoryPanel';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

// Statuses that mean CI still owes us results, so the page keeps polling.
const IN_FLIGHT_STATUSES = new Set<string>(['pending', 'running', 'ingesting']);
const POLL_INTERVAL_MS = 10_000;

// The build banner comes and goes as you switch execution tabs. Its slot is
// always rendered for automated runs and reserves exactly one banner's height,
// so the content below it stays put instead of jumping.
const BUILD_BANNER_BOX =
  'flex flex-wrap items-center gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-[var(--body-sm)] text-[var(--body)]';
const BUILD_BANNER_SLOT = 'min-h-[2.375rem]';

// Sentinel for the assignee filter: '' means "any", this means "nobody".
const UNASSIGNED_FILTER = '__unassigned__';

// One pill's height, held whether the build has eight statuses or none.
const STATUS_FILTER_ROW = 'min-h-[1.25rem]';

// ─── Status config ────────────────────────────────────────────────────────────

const EXEC_STATUS_ICONS: Record<ExecutionStatus, React.ComponentType<{ className?: string }>> = {
  not_executed: Circle,
  in_progress: ArrowRight,
  completed: CheckCircle2,
  passed: CheckCircle2,
  failed: XCircle,
  skipped: ArrowRight,
  error: AlertTriangle,
  other: MoreHorizontal,
};

const EXEC_OPTIONS: { value: ExecutionStatus; label: string; color: string }[] = [
  { value: 'not_executed', label: 'Not Executed', color: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]' },
  { value: 'in_progress', label: 'In Progress', color: 'bg-[var(--thinking)]/30 text-[var(--thinking)]' },
  { value: 'completed', label: 'Completed', color: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' },
  { value: 'passed', label: 'Passed', color: 'bg-[var(--chart-2)]/20 text-[var(--success-ink)]' },
  { value: 'failed', label: 'Failed', color: 'bg-[var(--destructive)]/20 text-[var(--destructive)]' },
  { value: 'skipped', label: 'Skipped', color: 'bg-[var(--gold)]/20 text-[var(--gold)]' },
  { value: 'error', label: 'Error', color: 'bg-[var(--thinking)]/30 text-[var(--thinking)]' },
  { value: 'other', label: 'Other', color: 'bg-[var(--chart-3)]/20 text-[var(--chart-3)]' },
];

// Aggregate-only statuses that are reserved for the Scenario Outline parent and
// must not appear in the per-sub-scenario dropdown or on plain (non-outline)
// items. They are auto-computed by the backend from the per-row statuses.
const AGGREGATE_STATUSES: ReadonlySet<ExecutionStatus> = new Set(['in_progress', 'completed']);

// Options for sub-scenarios (per-row dropdown) and for plain (non-outline) items.
const SUB_SCENARIO_EXEC_OPTIONS: { value: ExecutionStatus; label: string; color: string }[] = EXEC_OPTIONS.filter(
  (o) => !AGGREGATE_STATUSES.has(o.value),
);

const RUN_STATUS_OPTIONS: { value: TestRunStatus; label: string }[] = [
  { value: 'created', label: 'Created' },
  { value: 'pending', label: 'Pending' },
  { value: 'running', label: 'Running' },
  { value: 'ingesting', label: 'Ingesting' },
  { value: 'partial', label: 'Partial' },
  { value: 'timed_out', label: 'Timed Out' },
  { value: 'failed', label: 'Failed' },
  { value: 'not_started', label: 'Not Started' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
];

function runStatusLabel(status: TestRunStatus): string {
  return RUN_STATUS_OPTIONS.find((opt) => opt.value === status)?.label ?? status;
}

function getIntegrationProvider(run: TestRun): 'github' | 'bamboo' | null {
  if (run.executionMode !== 'automated') return null;
  if (run.testSuiteBambooPlanId || run.testSuiteBambooPlan) return 'bamboo';
  if (run.testSuiteWorkflowId || run.testSuiteWorkflow) return 'github';
  const provider = (run.scopeFilter as { integrationProvider?: unknown } | null | undefined)?.integrationProvider;
  if (provider === 'bamboo' || provider === 'github') return provider;
  return 'github';
}

function StatusDropdown<T extends string>({
  value,
  options,
  onChange,
  triggerClassName,
  menuClassName,
  optionClassName,
  disabled = false,
  disabledTitle,
  testId,
}: {
  value: T;
  options: { value: T; label: string; color?: string; icon?: React.ComponentType<{ className?: string }> }[];
  onChange: (val: T) => void;
  triggerClassName: string;
  menuClassName?: string;
  /** Renders the current status as a static badge — used when results are pipeline-owned. */
  disabled?: boolean;
  disabledTitle?: string;
  testId?: string;
  optionClassName?: (opt: { value: T; label: string; color?: string; icon?: React.ComponentType<{ className?: string }> }) => string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handle = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [open]);

  const selected = options.find((o) => o.value === value);
  const Icon = selected?.icon;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => { if (!disabled) setOpen((v) => !v); }}
        disabled={disabled}
        data-testid={testId}
        title={disabled ? disabledTitle : undefined}
        className={`${triggerClassName} ${disabled ? '!cursor-default opacity-90' : ''}`}
      >
        {Icon && <Icon className="inline w-3 h-3 mr-1" />}
        {selected?.label ?? value}
      </button>
      {open && !disabled && (
        <div className={`absolute right-0 mt-1 z-20 min-w-[140px] rounded-md border border-[var(--border)] bg-[var(--card)] p-1 shadow-lg ${menuClassName ?? ''}`}>
          {options.map((opt) => {
            const OptionIcon = opt.icon;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={optionClassName ? optionClassName(opt) : ''}
              >
                {OptionIcon && <OptionIcon className="inline w-3 h-3 mr-1" />}
                {opt.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const LOCKED_RESULT_HINT = 'Results are reported by the automation pipeline and cannot be edited manually';

const STEP_STATUS_BUTTONS: { value: StepExecutionStatus; label: string; active: string; icon: string }[] = [
  { value: 'passed', label: 'Pass', icon: '✓', active: 'bg-[var(--chart-2)]/20 text-[var(--success-ink)] border-[var(--chart-2)]/40' },
  { value: 'failed', label: 'Fail', icon: '✗', active: 'bg-[var(--destructive)]/20 text-[var(--destructive)] border-[var(--destructive)]/40' },
  { value: 'skipped', label: 'Skip', icon: '→', active: 'bg-[var(--gold)]/20 text-[var(--gold)] border-[var(--gold)]/40' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function nearestBackground(folder: Folder | undefined): { background: string; folderName: string } | null {
  let f = folder;
  while (f) {
    if (f.background) return { background: f.background, folderName: f.name };
    f = f.parent;
  }
  return null;
}

function parseStepStatuses(raw: string | null): StepStatus[] {
  if (!raw) return [];
  try { return JSON.parse(raw) as StepStatus[]; } catch { return []; }
}

function extractSnapshotContent(snapshotSteps: unknown): string {
  if (!snapshotSteps) return '';
  if (typeof snapshotSteps === 'string') return snapshotSteps;
  if (typeof snapshotSteps === 'object') {
    const candidate = snapshotSteps as { rawContent?: unknown };
    if (typeof candidate.rawContent === 'string') return candidate.rawContent;
  }
  return '';
}

function deriveManualRunStatusFromItems(items: TestRunItem[]): TestRunStatus {
  if (!items.length) return 'not_started';
  const notExecutedCount = items.filter((item) => item.executionStatus === 'not_executed').length;
  if (notExecutedCount === items.length) return 'not_started';
  if (notExecutedCount === 0) return 'completed';
  return 'in_progress';
}

function deriveOverallStatus(statuses: StepStatus[], totalSteps: number): ExecutionStatus {
  if (statuses.length === 0) return 'not_executed';
  if (statuses.some((s) => s.status === 'failed')) return 'failed';
  const done = statuses.filter((s) => s.status !== 'not_executed').length;
  if (done === totalSteps && statuses.every((s) => s.status === 'passed' || s.status === 'skipped')) return 'passed';
  if (done > 0) return 'not_executed';
  return 'not_executed';
}

// ─── ColorizedStep ─────────────────────────────────────────────────────────────

function StepLine({ step }: { step: string }) {
  const { keyword, colorClass, rest, indent } = colorizeStep(step);
  if (!keyword) return <span className="text-[var(--muted-foreground)]">{step}</span>;
  return (
    <>
      <span className="select-none">{indent}</span>
      <span className={`font-semibold ${colorClass}`}>{keyword}</span>
      {' '}
      <span className="text-[var(--foreground)]">{rest}</span>
    </>
  );
}

function DataTable({ rows }: { rows: string[][] }) {
  if (rows.length === 0) return null;
  const hasHeader = rows.length > 1;
  const [header, ...body] = hasHeader ? rows : [[], ...rows];

  return (
    <div className="ml-6 mt-1 mb-1 overflow-x-auto">
      <table className="text-xs font-mono border border-[var(--border)] rounded">
        {hasHeader && header.length > 0 && (
          <thead>
            <tr className="bg-[var(--surface-300)]">
              {header.map((cell, i) => (
                <th
                  key={i}
                  className="px-3 py-1 text-left font-semibold text-[var(--muted-foreground)] border-b border-[var(--border)] whitespace-nowrap"
                >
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

function DocStringBlock({
  content,
  mediaType,
}: {
  content: string;
  mediaType?: string;
}) {
  return (
    <div className="ml-6 mt-1 mb-1 rounded border border-[var(--border)] bg-[var(--surface-300)]">
      {mediaType && (
        <div className="px-3 py-1 border-b border-[var(--border)] text-[var(--caption)] font-semibold text-[var(--ink)]">
          {mediaType}
        </div>
      )}
      <pre className="px-3 py-2 text-xs font-mono text-[var(--foreground)] whitespace-pre-wrap overflow-x-auto">
        {content}
      </pre>
    </div>
  );
}

// ─── Artifact row ─────────────────────────────────────────────────────────────

const TEXT_MIME_TYPES = new Set(['text/plain', 'text/csv', 'application/json', 'text/xml', 'application/xml', 'text/html']);

function ArtifactRow({ artifact, onDelete }: { artifact: TestRunArtifact; onDelete: (id: number) => void }) {
  const url = `${BASE_URL.replace('/api/v1', '')}/uploads/${artifact.storedName}`;
  const [lightbox, setLightbox] = useState(false);
  const [textViewer, setTextViewer] = useState(false);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textLoading, setTextLoading] = useState(false);
  const isImage = artifact.mimeType?.startsWith('image/');
  const isText = TEXT_MIME_TYPES.has(artifact.mimeType ?? '');
  const sizeLabel =
    artifact.size < 1024 ? `${artifact.size} B`
    : artifact.size < 1024 * 1024 ? `${(artifact.size / 1024).toFixed(1)} KB`
    : `${(artifact.size / 1024 / 1024).toFixed(1)} MB`;

  const openTextViewer = async () => {
    setTextViewer(true);
    if (textContent !== null) return;
    setTextLoading(true);
    try {
      const res = await fetch(url);
      setTextContent(await res.text());
    } catch {
      setTextContent('Failed to load file content.');
    } finally {
      setTextLoading(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2 py-1 px-2 rounded bg-[var(--surface-300)] text-xs">
        {isImage ? (
          <button type="button" onClick={() => setLightbox(true)} className="shrink-0">
            <img src={url} alt={artifact.originalName} className="h-8 w-12 object-cover rounded border border-[var(--border)] hover:opacity-80 transition-opacity" />
          </button>
        ) : (
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-[var(--muted-foreground)]">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
          </svg>
        )}
        {isImage ? (
          <button type="button" onClick={() => setLightbox(true)} className="flex-1 truncate text-left text-[var(--accent)] hover:underline">
            {artifact.originalName}
          </button>
        ) : isText ? (
          <button type="button" onClick={openTextViewer} className="flex-1 truncate text-left text-[var(--accent)] hover:underline">
            {artifact.originalName}
          </button>
        ) : (
          <a href={url} target="_blank" rel="noopener noreferrer" className="flex-1 truncate text-[var(--accent)] hover:underline">
            {artifact.originalName}
          </a>
        )}
        <span className="text-[var(--muted-foreground)] shrink-0">{sizeLabel}</span>
        <button type="button" onClick={() => onDelete(artifact.id)} className="text-[var(--muted-foreground)] hover:text-[var(--destructive)] shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
          </svg>
        </button>
      </div>

      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightbox(false)}
        >
          <img
            src={url}
            alt={artifact.originalName}
            className="max-h-full max-w-full rounded shadow-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            type="button"
            onClick={() => setLightbox(false)}
            className="absolute top-4 right-4 text-white/80 hover:text-white"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      )}

      {textViewer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setTextViewer(false)}
        >
          <div
            className="relative flex flex-col bg-[var(--surface-100)] rounded-lg shadow-2xl w-full max-w-4xl max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)] shrink-0">
              <span className="text-sm font-medium text-[var(--foreground)] truncate">{artifact.originalName}</span>
              <div className="flex items-center gap-2 shrink-0 ml-3">
                <a href={url} download={artifact.originalName} className="text-xs text-[var(--accent)] hover:underline">Download</a>
                <button type="button" onClick={() => setTextViewer(false)} className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="overflow-auto flex-1 p-4">
              {textLoading ? (
                <p className="text-sm text-[var(--muted-foreground)]">Loading...</p>
              ) : (
                <pre className="text-xs font-mono text-[var(--foreground)] whitespace-pre-wrap break-words">{textContent}</pre>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ─── AssigneeSelect ───────────────────────────────────────────────────────────

function AssigneeSelect({
  value,
  members,
  onSave,
  className,
}: {
  value: string;
  members: ProjectMember[];
  onSave: (val: string) => void;
  className?: string;
}) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);

  useEffect(() => { setQuery(value); }, [value]);

  const filtered = query.trim()
    ? members.filter(
        (m) =>
          m.user.name.toLowerCase().includes(query.toLowerCase()) ||
          m.user.email.toLowerCase().includes(query.toLowerCase()),
      )
    : members;

  const handleSelect = (member: ProjectMember) => {
    setQuery(member.user.name);
    setOpen(false);
    onSave(member.user.name);
  };

  const handleBlur = () => {
    setTimeout(() => {
      setOpen(false);
      if (query.trim() !== (value ?? '').trim()) onSave(query.trim());
    }, 150);
  };

  return (
    <div className={`relative ${className ?? ''}`}>
      <input
        type="text"
        value={query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={handleBlur}
        placeholder="Assignee"
        className="w-full rounded border border-[var(--border)] bg-transparent px-2 py-0.5 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:border-[var(--ring)] focus:outline-none"
      />
      {open && filtered.length > 0 && (
        <div className="absolute z-50 top-full left-0 mt-0.5 min-w-[160px] rounded-md border border-border bg-popover shadow-md overflow-hidden">
          {filtered.slice(0, 8).map((m) => (
            <button
              key={m.id}
              type="button"
              onMouseDown={(e) => { e.preventDefault(); handleSelect(m); }}
              className="flex w-full items-center gap-2 px-2 py-1.5 text-xs hover:bg-accent text-left text-popover-foreground"
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px] font-medium">
                {m.user.name.charAt(0).toUpperCase()}
              </span>
              <span className="flex-1 truncate">{m.user.name}</span>
              <span className="text-muted-foreground truncate text-[10px]">{m.user.email}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Item row ─────────────────────────────────────────────────────────────────

export function ItemRow({ runId, item, onUpdate, onDelete, embeddedMap, defaultExpanded = false, hideDelete = false, projectMembers = [], buildQuery = '', resultsLocked = false }: {
  item: TestRunItem;
  runId: number;
  /** Query string ('?build=N' or '') appended to execution-page links so the selected build survives navigation. */
  buildQuery?: string;
  onUpdate: (
    id: number,
    payload: {
      itemPatch: Partial<TestRunItem>;
      runPatch?: Partial<Pick<TestRun, 'status' | 'startedAt' | 'finishedAt'>>;
      summary?: { total: number; executed: number; byExecutionStatus: Record<string, number> };
      execution?: {
        id: number;
        executionIndex: number;
        status: TestRunStatus;
        startedAt: string | null;
        finishedAt: string | null;
        summary: { total: number; executed: number; byExecutionStatus: Record<string, number> };
      };
    },
  ) => void;
  onDelete: (id: number) => void;
  embeddedMap: Map<string, string[]>;
  defaultExpanded?: boolean;
  hideDelete?: boolean;
  projectMembers?: ProjectMember[];
  /**
   * True for automated runs: statuses come back from the CI pipeline, so the
   * result controls are read-only. Notes, assignee and artifacts stay editable.
   */
  resultsLocked?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [uploading, setUploading] = useState(false);
  const [uploadingStepIdx, setUploadingStepIdx] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [attachmentsOpen, setAttachmentsOpen] = useState(true);
  const [dragOverStepIdx, setDragOverStepIdx] = useState<number | null>(null);
  const [jiraModalOpen, setJiraModalOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const stepFileRefs = useRef<Record<number, HTMLInputElement | null>>({});

  const tc = item.testCase;
  const displayTitle = item.snapshotTitle || tc?.title || 'Untitled test case';

  const hasSnapshotStepsList = item.snapshotStepsList && item.snapshotStepsList.length > 0;
  const snapshotStepsList = (item.snapshotStepsList ?? []) as SnapshotStep[];

  const rawContent = extractSnapshotContent(item.snapshotSteps) || tc?.content || '';
  const snapshotContent = !hasSnapshotStepsList ? rawContent : '';
  const displayContent = hasSnapshotStepsList ? '' : snapshotContent;

  const folder = tc?.folder;
  const bg = nearestBackground(folder ?? undefined);
  const bgSteps: ExpandedStep[] = bg ? parseStepsWithTables(bg.background).map((s) => ({ text: s.text, table: s.table, docString: s.docString })) : [];

  const parsedStepsFromList: ExpandedStep[] = hasSnapshotStepsList
    ? snapshotStepsList.map((s) => ({ text: s.text, table: s.table, docString: s.docString }))
    : [];
  const parsedStepsFromContent = displayContent ? parseStepsWithTables(displayContent) : [];
  // Detect scenario outline from raw content even when snapshotStepsList is
  // present (which would otherwise leave displayContent empty).
  const compiledOutline = rawContent ? compileScenarioOutline(rawContent) : null;
  const expandedScenarioSteps: ExpandedStep[] = compiledOutline
    ? []
    : expandEmbeddedCalls(hasSnapshotStepsList ? parsedStepsFromList : parsedStepsFromContent, embeddedMap);
  const allStepCount = compiledOutline ? 0 : bgSteps.length + expandedScenarioSteps.length;

  const [expandedOutlineRows, setExpandedOutlineRows] = useState<Set<number>>(new Set());

  const stepStatuses = parseStepStatuses(item.stepStatuses);
  const outlineExecutionStatuses: { row: number; status: ExecutionStatus }[] = useMemo(() => {
    if (!Array.isArray(item.outlineExecutionStatuses)) return [];
    return item.outlineExecutionStatuses
      .filter((e) => e && typeof e.row === 'number' && typeof e.status === 'string')
      .map((e) => ({ row: e.row, status: e.status as ExecutionStatus }));
  }, [item.outlineExecutionStatuses]);

  const expandedOutlineRowsData: ExpandedStep[][] = useMemo(() => {
    if (!compiledOutline) return [];
    return compiledOutline.map((row) => expandEmbeddedCalls(parseStepsWithTables(row.steps.join('\n')), embeddedMap));
  }, [compiledOutline, embeddedMap]);
  const outlineStepCountPerRow = compiledOutline ? bgSteps.length + (expandedOutlineRowsData[0]?.length ?? 0) : 0;
  const totalSteps = compiledOutline ? outlineStepCountPerRow * compiledOutline.length : allStepCount;

  const getRowStepStatuses = (rowIdx: number): StepStatus[] => {
    if (!compiledOutline) return stepStatuses.filter((s) => s.outlineRow === undefined);
    return stepStatuses.filter((s) => s.outlineRow === rowIdx);
  };
  const getRowOverallStatus = (rowIdx: number): ExecutionStatus => {
    if (!compiledOutline) return item.executionStatus;
    // Source of truth: per-row outlineExecutionStatuses when present.
    const explicit = outlineExecutionStatuses.find((e) => e.row === rowIdx);
    if (explicit) return explicit.status;
    // Fall back to deriving from per-row step statuses if the user has been
    // recording individual step results for this row.
    const rowStepEntries = getRowStepStatuses(rowIdx);
    if (rowStepEntries.length > 0) {
      const rowSteps = expandedOutlineRowsData[rowIdx] ?? [];
      return deriveOverallStatus(rowStepEntries, bgSteps.length + rowSteps.length);
    }
    // Last resort: item-level executionStatus (list-view fallback).
    return item.executionStatus;
  };
  const getRowDoneCount = (rowIdx: number): number => {
    if (!compiledOutline) {
      return stepStatuses.filter((s) => s.outlineRow === undefined && s.status !== 'not_executed').length;
    }
    const rowStatus = getRowOverallStatus(rowIdx);
    if (rowStatus === 'not_executed') return 0;
    const stepDone = stepStatuses.filter((s) => s.outlineRow === rowIdx && s.status !== 'not_executed').length;
    return Math.max(stepDone, 1);
  };
  const toggleOutlineRow = (rowIdx: number) => {
    setExpandedOutlineRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowIdx)) next.delete(rowIdx);
      else next.add(rowIdx);
      return next;
    });
  };
  const expandAllOutlineRows = () => {
    if (!compiledOutline) return;
    setExpandedOutlineRows(new Set(compiledOutline.map((_, i) => i)));
  };
  const collapseAllOutlineRows = () => setExpandedOutlineRows(new Set());
  const allOutlineRowsExpanded = !!compiledOutline && expandedOutlineRows.size === compiledOutline.length;

  const doneCount = compiledOutline
    ? compiledOutline.filter((_, i) => getRowOverallStatus(i) !== 'not_executed').length
    : stepStatuses.filter((s) => s.outlineRow === undefined && s.status !== 'not_executed').length;

  const getStepStatus = (index: number, outlineRow?: number): StepExecutionStatus => {
    const entry = outlineRow !== undefined
      ? stepStatuses.find((s) => s.index === index && s.outlineRow === outlineRow)
      : stepStatuses.find((s) => s.index === index && s.outlineRow === undefined);
    return entry?.status ?? 'not_executed';
  };

  const handleStepStatus = async (index: number, clicked: StepExecutionStatus, outlineRow?: number) => {
    if (resultsLocked) return;
    const current = getStepStatus(index, outlineRow);
    const newStatus: StepExecutionStatus = current === clicked ? 'not_executed' : clicked;

    const updated: StepStatus[] = stepStatuses.filter(
      outlineRow !== undefined
        ? (s) => !(s.index === index && s.outlineRow === outlineRow)
        : (s) => !(s.index === index && s.outlineRow === undefined),
    );
    if (newStatus !== 'not_executed') {
      updated.push(outlineRow !== undefined ? { index, status: newStatus, outlineRow } : { index, status: newStatus });
    }

    try {
      // Send only `stepStatuses` and let the backend auto-compute the parent
      // (Scenario Outline) status from the per-row sub-scenario statuses.
      const res = await testRunsApi.updateItem(runId, item.id, { stepStatuses: updated });
      onUpdate(item.id, {
        itemPatch: res.data.item,
        runPatch: {
          status: res.data.run.status,
          startedAt: res.data.run.startedAt,
          finishedAt: res.data.run.finishedAt,
        },
        summary: res.data.run.summary,
        execution: res.data.execution,
      });
    } catch {}
  };

  const handleRowStatusChange = async (rowIdx: number, status: ExecutionStatus) => {
    if (resultsLocked || !compiledOutline) return;
    const rowCount = compiledOutline.length;
    const map = new Map<number, ExecutionStatus>();
    for (const entry of outlineExecutionStatuses) map.set(entry.row, entry.status);
    for (let i = 0; i < rowCount; i++) {
      if (!map.has(i)) map.set(i, item.executionStatus);
    }
    map.set(rowIdx, status);
    const nextOutlineStatuses = Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([row, s]) => {
        const entry: { row: number; status: ExecutionStatus; name?: string } = { row, status: s };
        const title = compiledOutline[row]?.title;
        if (title) entry.name = title;
        return entry;
      });

    const prevItem = item.executionStatus;
    const prevRowStatuses = item.outlineExecutionStatuses ?? null;
    onUpdate(item.id, {
      itemPatch: {
        outlineExecutionStatuses: nextOutlineStatuses,
      },
    });
    try {
      // Send only `outlineExecutionStatuses` and let the backend auto-compute
      // the parent (executionStatus) from the per-row statuses:
      //   - all not_executed                          → no change
      //   - some touched, some not                    → in_progress
      //   - all touched, all same status              → that status
      //   - all touched, mixed (e.g. passed + failed) → completed
      const res = await testRunsApi.updateItem(runId, item.id, {
        outlineExecutionStatuses: nextOutlineStatuses,
      });
      onUpdate(item.id, {
        itemPatch: res.data.item,
        runPatch: {
          status: res.data.run.status,
          startedAt: res.data.run.startedAt,
          finishedAt: res.data.run.finishedAt,
        },
        summary: res.data.run.summary,
        execution: res.data.execution,
      });
    } catch {
      onUpdate(item.id, {
        itemPatch: { executionStatus: prevItem, outlineExecutionStatuses: prevRowStatuses },
      });
    }
  };

const handleStatusChange = async (status: ExecutionStatus) => {
    if (resultsLocked) return;
    const prevStatus = item.executionStatus;
    const isOutline = !!compiledOutline && compiledOutline.length > 1;
    // Aggregate-only statuses (In progress, Completed) are reserved for the
    // Scenario Outline parent. Don't propagate them to sub-scenarios.
    const isAggregate = AGGREGATE_STATUSES.has(status);
    const nextOutlineStatuses = isOutline && !isAggregate
      ? (compiledOutline ?? []).map((_, i) => ({ row: i, status }))
      : null;

    onUpdate(item.id, {
      itemPatch: {
        executionStatus: status,
        ...(nextOutlineStatuses ? { outlineExecutionStatuses: nextOutlineStatuses } : {}),
      },
    });
    try {
      const res = await testRunsApi.updateItem(runId, item.id, {
        executionStatus: status,
        ...(nextOutlineStatuses
          ? { applyToAllOutlineRows: true, outlineExecutionStatuses: nextOutlineStatuses }
          : {}),
      });
      onUpdate(item.id, {
        itemPatch: res.data.item,
        runPatch: {
          status: res.data.run.status,
          startedAt: res.data.run.startedAt,
          finishedAt: res.data.run.finishedAt,
        },
        summary: res.data.run.summary,
        execution: res.data.execution,
      });
    } catch {
      onUpdate(item.id, { itemPatch: { executionStatus: prevStatus } });
    }
  };

  const handleAssignedTo = useCallback(async (val: string) => {
    if (val === (item.assignedTo ?? '')) return;
    try {
      const res = await testRunsApi.updateItem(runId, item.id, { assignedTo: val });
      onUpdate(item.id, {
        itemPatch: res.data.item,
        runPatch: {
          status: res.data.run.status,
          startedAt: res.data.run.startedAt,
          finishedAt: res.data.run.finishedAt,
        },
        summary: res.data.run.summary,
        execution: res.data.execution,
      });
    } catch {}
  }, [item.id, item.assignedTo, onUpdate, runId]);

  const handleNotes = useCallback(async (e: React.FocusEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    if (val === (item.notes ?? '')) return;
    try {
      const res = await testRunsApi.updateItem(runId, item.id, { notes: val });
      onUpdate(item.id, {
        itemPatch: res.data.item,
        runPatch: {
          status: res.data.run.status,
          startedAt: res.data.run.startedAt,
          finishedAt: res.data.run.finishedAt,
        },
        summary: res.data.run.summary,
        execution: res.data.execution,
      });
    } catch {}
  }, [item.id, item.notes, onUpdate, runId]);

  const doUpload = async (file: File, stepIndex?: number) => {
    if (stepIndex !== undefined) setUploadingStepIdx(stepIndex);
    else setUploading(true);
    try {
      const res = await testRunsApi.uploadArtifact(item.id, file, stepIndex);
      onUpdate(item.id, { itemPatch: { artifacts: [...item.artifacts, res.data] } });
    } catch {}
    if (stepIndex !== undefined) setUploadingStepIdx(null);
    else setUploading(false);
  };

  const handleItemFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) { doUpload(file); if (fileRef.current) fileRef.current.value = ''; }
  };

  const handleStepFileChange = (stepIndex: number) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) { doUpload(file, stepIndex); const ref = stepFileRefs.current[stepIndex]; if (ref) ref.value = ''; }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) doUpload(file);
  };

  const handleDeleteArtifact = async (artifactId: number) => {
    try {
      await testRunsApi.deleteArtifact(artifactId);
      onUpdate(item.id, { itemPatch: { artifacts: item.artifacts.filter((a) => a.id !== artifactId) } });
    } catch {}
  };

  const statusOpt = EXEC_OPTIONS.find((o) => o.value === item.executionStatus) ?? EXEC_OPTIONS[0];
  const itemArtifacts = item.artifacts.filter((a) => a.stepIndex === null || a.stepIndex === undefined);

  const renderSteps = (steps: ExpandedStep[], indexOffset: number, isBackground: boolean, outlineRow?: number) => {
    return steps.map((step, i) => {
      const globalIdx = indexOffset + i;
      const status = getStepStatus(globalIdx, outlineRow);
      const stepArtifacts = item.artifacts.filter((a) => a.stepIndex === globalIdx);

      return (
        <div
          key={globalIdx}
          onDragOver={(e) => { e.preventDefault(); setDragOverStepIdx(globalIdx); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOverStepIdx(null); }}
          onDrop={(e) => { e.preventDefault(); setDragOverStepIdx(null); const file = e.dataTransfer.files[0]; if (file) doUpload(file, globalIdx); }}
        >
          <div className={`flex flex-col gap-1 px-3 py-1.5 rounded transition-colors ${
            isBackground ? 'bg-[var(--thinking)]/10' : 'bg-[var(--card)]'
          } border border-transparent ${
            dragOverStepIdx === globalIdx ? 'ring-1 ring-inset ring-[var(--ring)] !bg-[var(--surface-300)]' :
            status === 'passed' ? 'border-l-2 border-l-[var(--chart-2)]' :
            status === 'failed' ? 'border-l-2 border-l-[var(--destructive)]' :
            status === 'skipped' ? 'border-l-2 border-l-[var(--gold)]' :
            'border-l-2 border-l-transparent'
          }`}>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono leading-5">
                <StepLine step={step.text} />
              </code>
              <div className="flex items-center gap-1 shrink-0">
                {STEP_STATUS_BUTTONS.map((btn) => (
                  <button
                    key={btn.value}
                    type="button"
                    onClick={() => handleStepStatus(globalIdx, btn.value, outlineRow)}
                    disabled={resultsLocked}
                    title={resultsLocked ? LOCKED_RESULT_HINT : btn.label}
                    className={`text-xs px-1.5 py-0.5 rounded border transition-colors ${status === btn.value ? btn.active : 'border-[var(--border)] text-[var(--muted-foreground)]'} ${resultsLocked ? 'opacity-50 cursor-default' : status === btn.value ? '' : 'hover:border-[var(--ring)]'}`}
                  >
                    {btn.icon}
                  </button>
                ))}
                <button
                  type="button"
                  title="Attach file to this step"
                  onClick={() => stepFileRefs.current[globalIdx]?.click()}
                  disabled={uploadingStepIdx === globalIdx}
                  className="text-xs px-1 py-0.5 rounded border border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--accent)] hover:border-[var(--accent)]/50 transition-colors"
                >
                  {uploadingStepIdx === globalIdx ? '…' : '📎'}
                </button>
                <input
                  type="file"
                  className="hidden"
                  ref={(el) => { stepFileRefs.current[globalIdx] = el; }}
                  onChange={handleStepFileChange(globalIdx)}
                />
              </div>
            </div>
            {step.table && step.table.length > 0 && <DataTable rows={step.table} />}
            {step.docString && (
              <DocStringBlock content={step.docString.content} mediaType={step.docString.mediaType} />
            )}
            {stepArtifacts.length > 0 && (
              <div className="pl-2 space-y-0.5">
                {stepArtifacts.map((a) => <ArtifactRow key={a.id} artifact={a} onDelete={handleDeleteArtifact} />)}
              </div>
            )}
          </div>
        </div>
      );
    });
  };

  return (
    <div className="border border-[var(--border)] rounded-lg overflow-visible">
      {/* Collapsed row */}
      <div className="flex items-center gap-3 px-3 py-2 bg-[var(--card)]">
        <button type="button" onClick={() => setExpanded((v) => !v)} className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform ${expanded ? 'rotate-90' : ''}`}>
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
        {tc ? (
          <Link href={`/projects/${tc.projectId}/test-cases/${tc.id}`} className="flex items-center gap-2 flex-1 min-w-0 group" title="View test case details">
            <span className="text-xs font-mono text-[var(--muted-foreground)] shrink-0 group-hover:text-[var(--accent)] transition-colors">{tc.refId}</span>
            <span className="text-sm text-[var(--foreground)] truncate group-hover:text-[var(--accent)] transition-colors">{displayTitle}</span>
          </Link>
        ) : (
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <span className="text-xs font-mono text-[var(--muted-foreground)] shrink-0">Unknown</span>
            <span className="text-sm text-[var(--muted-foreground)] truncate">{displayTitle}</span>
          </div>
        )}
        {totalSteps > 0 && (
          <span className="hidden sm:inline text-xs text-[var(--muted-foreground)] shrink-0">
            {compiledOutline
              ? `${doneCount}/${compiledOutline.length} scenarios`
              : `${doneCount}/${totalSteps} steps`}
          </span>
        )}

        <AssigneeSelect
          value={item.assignedTo ?? ''}
          members={projectMembers}
          onSave={handleAssignedTo}
          className="hidden sm:block w-28"
        />

        <StatusDropdown
          value={item.executionStatus}
          options={(!!compiledOutline && compiledOutline.length > 1 ? EXEC_OPTIONS : SUB_SCENARIO_EXEC_OPTIONS).map((opt) => ({
            ...opt,
            icon: EXEC_STATUS_ICONS[opt.value],
          }))}
          onChange={handleStatusChange}
          testId={`item-status-${item.id}`}
          disabled={resultsLocked}
          disabledTitle={LOCKED_RESULT_HINT}
          triggerClassName={`rounded-full px-2 py-0.5 text-xs font-medium cursor-pointer flex items-center gap-1 ${statusOpt.color}`}
          optionClassName={(opt) =>
            `w-full rounded px-2 py-1 text-left text-xs flex items-center gap-1 ${opt.value === item.executionStatus ? opt.color : 'text-[var(--foreground)] hover:bg-[var(--surface-300)]'}`
          }
        />

        <button type="button" onClick={() => { setExpanded(true); fileRef.current?.click(); }} className="flex items-center gap-1 text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)] hover:text-[var(--foreground)] shrink-0" title="Upload artifact">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
          </svg>
          {item.artifacts.length > 0 && <span>{item.artifacts.length}</span>}
        </button>
        <button
          type="button"
          onClick={() => setJiraModalOpen(true)}
          title={item.jiraPostedAt
            ? `Posted to ${item.jiraTicketId} · ${new Date(item.jiraPostedAt).toLocaleString()} — click to re-post`
            : 'Post to JIRA'}
          className={`flex items-center gap-0.5 text-xs shrink-0 transition-colors ${item.jiraPostedAt ? 'text-[var(--success-ink)] hover:opacity-80' : 'text-[var(--muted-foreground)] hover:text-[var(--accent)]'}`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </svg>
          {item.jiraPostedAt && <span>✓</span>}
        </button>
        {tc && (
          <Link
            href={`/projects/${tc.projectId}/test-runs/${item.testRunId}/test-cases/${tc.id}${buildQuery}`}
            className="text-[var(--muted-foreground)] hover:text-[var(--accent)] transition-colors shrink-0 px-1"
            title="Open individual execution page"
            aria-label="Open individual execution page"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 3h6v6" />
              <path d="M10 14 21 3" />
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
            </svg>
          </Link>
        )}
        {!hideDelete && (
          <button
            type="button"
            onClick={() => onDelete(item.id)}
            title="Remove from run"
            className="text-[var(--muted-foreground)] hover:text-[var(--destructive)] transition-colors ml-1 shrink-0 px-1"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
            </svg>
          </button>
        )}
        <input ref={fileRef} type="file" className="hidden" onChange={handleItemFileChange} />
      </div>

      {jiraModalOpen && (
        <JiraCommentModal
          item={item}
          open={jiraModalOpen}
          onClose={() => setJiraModalOpen(false)}
          onPosted={(updated) => { onUpdate(item.id, { itemPatch: updated }); setJiraModalOpen(false); }}
        />
      )}

      {/* Expanded panel */}
      {expanded && (
        <div className="border-t border-[var(--border)] bg-[var(--surface-200)] space-y-4 p-3">

          {/* Assignee (mobile) */}
          <div className="sm:hidden space-y-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Assigned to</label>
            <AssigneeSelect
              value={item.assignedTo ?? ''}
              members={projectMembers}
              onSave={handleAssignedTo}
              className="w-full"
            />
          </div>

          {/* Steps section */}
          {(displayContent || bg || hasSnapshotStepsList) && (
            <div className="space-y-1">
              {/* Collapsible list of expanded scenarios for Scenario Outlines */}
              {compiledOutline && compiledOutline.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
                      Scenarios ({compiledOutline.length})
                    </span>
                    <span className="flex-1" />
                    {allOutlineRowsExpanded ? (
                      <button
                        type="button"
                        onClick={collapseAllOutlineRows}
                        className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"
                      >
                        Collapse all
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={expandAllOutlineRows}
                        className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"
                      >
                        Expand all
                      </button>
                    )}
                  </div>
                  <ul className="space-y-1">
                    {compiledOutline.map((row, rowIdx) => {
                      const isOpen = expandedOutlineRows.has(rowIdx);
                      const rowStatus = getRowOverallStatus(rowIdx);
                      const rowOpt = EXEC_OPTIONS.find((o) => o.value === rowStatus) ?? EXEC_OPTIONS[0];
                      const RowIcon = EXEC_STATUS_ICONS[rowStatus];
                      const rowDataEntries = Object.entries(row.rowData);
                      const rowStepCount = expandedOutlineRowsData[rowIdx]?.length ?? 0;
                      const rowTotalSteps = bgSteps.length + rowStepCount;
                      const rowDoneCount = getRowDoneCount(rowIdx);
                      return (
                        <li
                          key={rowIdx}
                          className="border border-[var(--border)] rounded-md bg-[var(--card)]"
                        >
                          <div className="flex items-stretch gap-0 hover:bg-[var(--surface-300)] transition-colors rounded-md">
                            <button
                              type="button"
                              onClick={() => toggleOutlineRow(rowIdx)}
                              className="flex items-center gap-2 flex-1 min-w-0 text-left px-2 py-1.5 rounded-l-md"
                              aria-expanded={isOpen}
                            >
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className={`shrink-0 transition-transform text-[var(--muted-foreground)] ${isOpen ? 'rotate-90' : ''}`}
                              >
                                <polyline points="9 18 15 12 9 6" />
                              </svg>
                              <span className="text-xs font-mono text-[var(--muted-foreground)] shrink-0">
                                #{rowIdx + 1}
                              </span>
                              <span className="text-sm text-[var(--foreground)] truncate flex-1 min-w-0" title={row.title}>
                                {row.title}
                              </span>
                              {rowDataEntries.length > 0 && (
                                <span className="hidden sm:inline text-xs text-[var(--muted-foreground)] truncate max-w-[200px] shrink-0">
                                  {rowDataEntries
                                    .slice(0, 3)
                                    .map(([k, v]) => `${k}=${v}`)
                                    .join(', ')}
                                </span>
                              )}
                              <span className="hidden sm:inline text-xs text-[var(--muted-foreground)] shrink-0">
                                {rowDoneCount}/{rowTotalSteps}
                              </span>
                            </button>
                            <div className="flex items-center pr-2">
                              <StatusDropdown
                                value={rowOpt.value}
                                options={SUB_SCENARIO_EXEC_OPTIONS.map((opt) => ({
                                  ...opt,
                                  icon: EXEC_STATUS_ICONS[opt.value],
                                }))}
                                onChange={(next) => handleRowStatusChange(rowIdx, next)}
                                disabled={resultsLocked}
                                disabledTitle={LOCKED_RESULT_HINT}
                                triggerClassName={`rounded-full pl-2 pr-1.5 py-0.5 text-xs font-medium cursor-pointer flex items-center gap-1 border border-[var(--border)] ${rowOpt.color}`}
                                optionClassName={(opt) =>
                                  `w-full rounded px-2 py-1 text-left text-xs flex items-center gap-1 ${opt.value === rowOpt.value ? opt.color : 'text-[var(--foreground)] hover:bg-[var(--surface-300)]'}`
                                }
                              />
                            </div>
                          </div>
                          {isOpen && (
                            <div className="border-t border-[var(--border)] p-2 space-y-1 bg-[var(--surface-200)]">
                              {bg && bgSteps.length > 0 && (
                                <div className="space-y-0.5">
                                  <p className="text-xs font-medium text-[var(--thinking)] mb-1">
                                    Background
                                    <span className="font-normal text-[var(--thinking)]/70 ml-1">· from {bg.folderName}</span>
                                  </p>
                                  {renderSteps(bgSteps, 0, true, rowIdx)}
                                </div>
                              )}
                              {(expandedOutlineRowsData[rowIdx]?.length ?? 0) > 0 && (
                                <div className="space-y-0.5 mt-1">
                                  <p className="text-xs font-medium text-[var(--muted-foreground)] mb-1">
                                    Scenario: {row.title}
                                  </p>
                                  {renderSteps(
                                    expandedOutlineRowsData[rowIdx] ?? [],
                                    bgSteps.length,
                                    false,
                                    rowIdx,
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <>
                  {/* Background steps for non-outline scenarios */}
                  {bg && bgSteps.length > 0 && (
                    <div className="space-y-0.5">
                      <p className="text-xs font-medium text-[var(--thinking)] mb-1">
                        Background
                        <span className="font-normal text-[var(--thinking)]/70 ml-1">· from {bg.folderName}</span>
                      </p>
                      {renderSteps(bgSteps, 0, true)}
                    </div>
                  )}

                  {/* Scenario steps for non-outline scenarios */}
                  {expandedScenarioSteps.length > 0 && (
                    <div className="space-y-0.5 mt-1">
                      {renderSteps(expandedScenarioSteps, bgSteps.length, false)}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Notes */}
          <div className="space-y-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Notes</label>
            <textarea defaultValue={item.notes ?? ''} onBlur={handleNotes} placeholder="Add notes…" rows={3}
              className="w-full rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-sm text-[var(--foreground)] resize-none focus:border-[var(--ring)] focus:outline-none" />
          </div>

          {/* Execution-level attachments */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setAttachmentsOpen((o) => !o)}
                className="flex items-center gap-1 text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)] hover:text-[var(--foreground)]"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform ${attachmentsOpen ? 'rotate-90' : ''}`}>
                  <polyline points="9 18 15 12 9 6" />
                </svg>
                Attachments
                {itemArtifacts.length > 0 && (
                  <span className="text-[var(--muted-foreground)] font-normal">({itemArtifacts.length})</span>
                )}
              </button>
              <Button type="button" variant="ghost" size="xs" onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? 'Uploading…' : '+ Upload'}
              </Button>
            </div>
            {attachmentsOpen && (
              <>
                {/* Drag-and-drop zone */}
                <div
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  className={`rounded border-2 border-dashed px-3 py-4 text-center text-xs transition-colors ${dragOver ? 'border-[var(--ring)] bg-[var(--surface-300)] text-[var(--foreground)]' : 'border-[var(--border)] text-[var(--muted-foreground)]'}`}
                >
                  Drop files here to attach to this execution
                </div>
                {itemArtifacts.length > 0 && (
                  <div className="space-y-1 mt-1">
                    {itemArtifacts.map((a) => <ArtifactRow key={a.id} artifact={a} onDelete={handleDeleteArtifact} />)}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main component ────────────────────────────────────────────────────────────

export default function TestRunDetail({ run: initialRun }: { run: TestRun }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [run, setRun] = useState<TestRun>(initialRun);
  // Automated runs get their results from the CI callback — every execution,
  // current or historical — so the per-item result controls are read-only.
  const resultsLocked = run.executionMode === 'automated';
  const [selectedExec, setSelectedExec] = useState<TestRunExecution | null>(initialRun.currentExecution ?? null);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [startingExecution, setStartingExecution] = useState(false);
  const [startExecConfirmOpen, setStartExecConfirmOpen] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameVal, setNameVal] = useState(run.name);
  const [embeddedMap, setEmbeddedMap] = useState<Map<string, string[]>>(new Map());

  // Add test cases modal state
  const [addModalOpen, setAddModalOpen] = useState(false);

  // Delete confirmation state
  const [deletingItemId, setDeletingItemId] = useState<number | null>(null);

  // Project members for assignee autocomplete
  const [projectMembers, setProjectMembers] = useState<ProjectMember[]>([]);
  const [dispatchingGithub, setDispatchingGithub] = useState(false);
  const [rerunningGithub, setRerunningGithub] = useState(false);
  const [githubRerunConfirmOpen, setGithubRerunConfirmOpen] = useState(false);
  const [triggeringBamboo, setTriggeringBamboo] = useState(false);
  const [bambooConfirmMode, setBambooConfirmMode] = useState<'run-new' | 'rerun' | null>(null);
  const [syncingSnapshots, setSyncingSnapshots] = useState(false);
  const [syncModeToConfirm, setSyncModeToConfirm] = useState<'all' | 'not_executed_only' | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);

  // ─── Result filters ─────────────────────────────────────────────────────────
  // Empty set = no status filter (show everything), so a fresh run is unfiltered.
  const [statusFilter, setStatusFilter] = useState<Set<string>>(() => new Set());
  const [searchFilter, setSearchFilter] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');

  const toggleStatusFilter = useCallback((status: string) => {
    setStatusFilter((prev) => {
      const next = new Set(prev);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  }, []);

  const clearFilters = useCallback(() => {
    setStatusFilter(new Set());
    setSearchFilter('');
    setAssigneeFilter('');
  }, []);

  const showErrorToast = (message: string) => {
    setToastError(message);
    setTimeout(() => setToastError(null), 3000);
  };

  // ─── Execution build selection (?build=<executionIndex>) ────────────────────
  const buildParam = searchParams.get('build');
  const isCurrentSelected = !selectedExec || selectedExec.id === (run.currentExecutionId ?? selectedExec.id);
  const buildQuery = buildParam && !isCurrentSelected ? `?build=${buildParam}` : '';

  const updateBuildParam = useCallback((index: number | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (index) params.set('build', String(index));
    else params.delete('build');
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }, [pathname, router, searchParams]);

  useEffect(() => {
    const index = buildParam ? Number(buildParam) : null;
    if (!index || !Number.isFinite(index)) {
      // Back to the current build: reload it if an older one was on screen.
      setSelectedExec((prev) => {
        if (prev && run.currentExecutionId && prev.id !== run.currentExecutionId) {
          testRunsApi.get(run.id).then((res) => {
            setRun(res.data);
            setSelectedExec(res.data.currentExecution ?? null);
          }).catch(() => {});
        }
        return prev;
      });
      return;
    }
    if (selectedExec?.executionIndex === index) return;
    testRunsApi.listExecutions(run.id, { index })
      .then((res) => {
        const target = res.data[0];
        if (!target) throw new Error(`Execution #${index} not found`);
        return testRunsApi.getExecution(run.id, target.id);
      })
      .then((res) => {
        const execution = res.data;
        setSelectedExec(execution);
        setRun((r) => ({ ...r, items: execution.items ?? [], bambooBuild: execution.bambooBuild ?? null }));
      })
      .catch((e: any) => {
        showErrorToast(e.message || `Failed to load execution #${index}`);
        updateBuildParam(null);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildParam, run.id]);

  const handleSelectExecution = (execution: TestRunExecution) => {
    // Each build has its own statuses, so a pill selected on the previous one
    // can silently hide everything here. Start the new tab unfiltered.
    clearFilters();
    updateBuildParam(execution.id === run.currentExecutionId ? null : execution.executionIndex);
  };

  // While an automated build is in flight, re-read the run so the newly opened
  // execution tab and its status land without a manual reload. Paused while an
  // older build is on screen so polling never yanks the view back to current.
  useEffect(() => {
    if (run.executionMode !== 'automated') return;
    if (!isCurrentSelected) return;
    // The execution row is the source of truth: run.status is a denormalized
    // mirror that can lag behind (it sits at 'created' while the build is
    // already 'pending'), so gating on it would never start the poll.
    if (!IN_FLIGHT_STATUSES.has(selectedExec?.status ?? run.status)) return;

    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const res = await testRunsApi.get(run.id);
        if (cancelled) return;
        setRun(res.data);
        setSelectedExec(res.data.currentExecution ?? null);
        setHistoryRefresh((n) => n + 1);
      } catch {
        // transient; the next tick retries
      }
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [run.id, run.status, run.executionMode, isCurrentSelected, selectedExec?.status]);

  const applyNewCurrentRun = (nextRun: TestRun) => {
    setRun(nextRun);
    setSelectedExec(nextRun.currentExecution ?? null);
    setHistoryRefresh((n) => n + 1);
    if (buildParam) updateBuildParam(null);
  };

  const handleStartExecutionConfirm = async () => {
    setStartingExecution(true);
    try {
      const res = await testRunsApi.startExecution(run.id);
      applyNewCurrentRun(res.data);
      setToastMessage(`Started Execution #${res.data.currentExecution?.executionIndex ?? ''} — previous results are kept in the build history.`);
      setTimeout(() => setToastMessage(null), 3000);
    } catch (e: any) {
      showErrorToast(e.message || 'Failed to start a new execution');
    } finally {
      setStartingExecution(false);
      setStartExecConfirmOpen(false);
    }
  };

  const handleAddItems = async (ids: number[]) => {
    try {
      const res = await testRunsApi.addItems(run.id, ids, selectedExec?.id);
      setRun((r) => {
        const items = [...r.items, ...res.data];
        const status = r.executionMode === 'manual' ? deriveManualRunStatusFromItems(items) : r.status;
        return { ...r, status, items };
      });
    } catch (e: any) {
      showErrorToast(e.message || 'Failed to add test cases to run');
    }
  };

  const handleItemDeleteClick = (itemId: number) => {
    setDeletingItemId(itemId);
  };

  const handleItemDeleteConfirm = async () => {
    if (!deletingItemId) return;
    try {
      await testRunsApi.removeItem(deletingItemId);
      setRun((r) => {
        const items = r.items.filter((item) => item.id !== deletingItemId);
        const status = r.executionMode === 'manual' ? deriveManualRunStatusFromItems(items) : r.status;
        return { ...r, status, items };
      });
      setDeletingItemId(null);
    } catch (e: any) {
      showErrorToast(e.message || 'Failed to remove test case');
      setDeletingItemId(null);
    }
  };

  useEffect(() => {
    testCasesApi.listEmbedded(run.projectId).then((r) => {
      setEmbeddedMap(new Map(r.data.map((es) => [es.title.toLowerCase(), parseSteps(es.content)])));
    });
  }, [run.projectId]);

  useEffect(() => {
    usersApi.getProjectMembers(run.projectId).then((r) => setProjectMembers(r.data)).catch(() => {});
  }, [run.projectId]);

  const handleStatusChange = async (status: TestRunStatus) => {
    const prevStatus = run.status;
    setRun((r) => ({ ...r, status }));
    try {
      const res = await testRunsApi.update(run.id, { status });
      setRun((r) => ({ ...r, status: res.data.status }));
    } catch (e: any) {
      setRun((r) => ({ ...r, status: prevStatus }));
      showErrorToast(e.message || 'Failed to update run status');
    }
  };

  const handleNameBlur = async () => {
    setEditingName(false);
    if (nameVal.trim() && nameVal.trim() !== run.name) {
      try {
        const res = await testRunsApi.update(run.id, { name: nameVal.trim() });
        setRun((r) => ({ ...r, name: res.data.name }));
      } catch {}
    }
  };

  const handleDispatchGithub = async () => {
    setDispatchingGithub(true);
    try {
      // The dispatch opens a new execution — previous builds stay in history.
      const res = await testRunsApi.dispatchGithub(run.id);
      applyNewCurrentRun(res.data);
      setToastMessage(`Dispatched Execution #${res.data.currentExecution?.executionIndex ?? ''} to GitHub — previous results are kept in the build history.`);
      setTimeout(() => setToastMessage(null), 3000);
    } catch (e: any) {
      showErrorToast(e.message || 'Failed to dispatch GitHub workflow');
    } finally {
      setDispatchingGithub(false);
    }
  };

  const handleRerunGithubConfirm = async () => {
    setRerunningGithub(true);
    try {
      // Re-dispatches the selected build in place — no new execution.
      const res = await testRunsApi.rerunGithub(run.id, selectedExec?.id);
      setRun(res.data);
      setSelectedExec(res.data.currentExecution ?? null);
      setHistoryRefresh((n) => n + 1);
      setToastMessage(`Re-running Execution #${res.data.currentExecution?.executionIndex ?? ''} on GitHub — its results will be overwritten.`);
      setTimeout(() => setToastMessage(null), 3000);
    } catch (e: any) {
      showErrorToast(e.message || 'Failed to re-run GitHub workflow');
    } finally {
      setRerunningGithub(false);
      setGithubRerunConfirmOpen(false);
    }
  };

  const handleBambooConfirm = async () => {
    if (!bambooConfirmMode) return;
    setTriggeringBamboo(true);
    try {
      if (bambooConfirmMode === 'run-new') {
        // A new build becomes a new execution of THIS run — previous builds stay in history.
        const res = await testRunsApi.runNewBambooBuild(run.id);
        applyNewCurrentRun(res.data);
      } else {
        const res = await testRunsApi.rerunBambooBuild(run.id, selectedExec?.id);
        setRun(res.data);
        setSelectedExec(res.data.currentExecution ?? null);
        setHistoryRefresh((n) => n + 1);
      }
    } catch (e: any) {
      showErrorToast(e.message || 'Failed to trigger Bamboo build');
    } finally {
      setTriggeringBamboo(false);
      setBambooConfirmMode(null);
    }
  };

  const handleSyncSnapshots = async (mode: 'all' | 'not_executed_only') => {
    setSyncModeToConfirm(mode);
  };

  const handleSyncSnapshotsConfirm = async () => {
    if (!syncModeToConfirm) return;
    setSyncingSnapshots(true);
    try {
      const res = await testRunsApi.syncSnapshots(run.id, syncModeToConfirm, selectedExec?.id);
      setRun(res.data);
      setSelectedExec(res.data.currentExecution ?? null);
      setToastMessage(syncModeToConfirm === 'all' ? 'All test snapshots synced and execution reset.' : 'Not executed snapshots synced.');
      setTimeout(() => setToastMessage(null), 2500);
    } catch (e: any) {
      showErrorToast(e.message || 'Failed to sync test snapshots');
    } finally {
      setSyncModeToConfirm(null);
      setSyncingSnapshots(false);
    }
  };

  const handleItemUpdate = useCallback((itemId: number, payload: {
    itemPatch: Partial<TestRunItem>;
    runPatch?: Partial<Pick<TestRun, 'status' | 'startedAt' | 'finishedAt'>>;
    summary?: { total: number; executed: number; byExecutionStatus: Record<string, number> };
    execution?: {
      id: number;
      executionIndex: number;
      status: TestRunStatus;
      startedAt: string | null;
      finishedAt: string | null;
      summary: { total: number; executed: number; byExecutionStatus: Record<string, number> };
    };
  }) => {
    if (payload.execution) {
      setSelectedExec((prev) =>
        prev && prev.id === payload.execution!.id
          ? { ...prev, status: payload.execution!.status, startedAt: payload.execution!.startedAt, finishedAt: payload.execution!.finishedAt }
          : prev,
      );
    }
    setRun((r) => {
      const updatedItems = r.items.map((item) => (item.id === itemId ? { ...item, ...payload.itemPatch } : item));
      // Edits to a historical build must not move the run-level status — the
      // run mirrors its CURRENT execution only.
      const editingCurrent = !payload.execution || payload.execution.id === (r.currentExecutionId ?? payload.execution.id);
      if (!editingCurrent) {
        return { ...r, items: updatedItems };
      }
      const nextStatus = payload.runPatch?.status ?? (r.executionMode === 'manual' ? deriveManualRunStatusFromItems(updatedItems) : r.status);
      return {
        ...r,
        status: nextStatus,
        startedAt: payload.runPatch?.startedAt ?? r.startedAt,
        finishedAt: payload.runPatch?.finishedAt ?? r.finishedAt,
        items: updatedItems,
      };
    });
  }, []);

  const statusOptions = run.executionMode === 'manual'
    ? RUN_STATUS_OPTIONS.filter((opt) => ['not_started', 'in_progress', 'completed'].includes(opt.value))
    : RUN_STATUS_OPTIONS;

  // Status shown/acted on: the selected build's own status for historical
  // builds, the run mirror for the current one.
  // Prefer the execution's own status over the run's denormalized copy, which
  // lags behind for automated builds.
  const effectiveStatus = selectedExec?.status ?? run.status;
  const githubTriggerBusy = dispatchingGithub || rerunningGithub;
  // The empty build a run is born with. The backend dispatches into it rather
  // than opening a second one, so there is nothing to re-run yet — mirror that
  // here instead of offering a button that would re-run a build that never ran.
  const selectedNeverTriggered =
    !!selectedExec &&
    (selectedExec.status === 'created' || selectedExec.status === 'not_started') &&
    !selectedExec.startedAt &&
    !selectedExec.githubRunId;
  const isBuildInFlight =
    run.executionMode === 'automated' && isCurrentSelected && IN_FLIGHT_STATUSES.has(effectiveStatus);
  const effectiveStatusOption = RUN_STATUS_OPTIONS.find((opt) => opt.value === effectiveStatus);

  // Assignees actually present on this run — filtering by a project member who
  // owns nothing here would only ever return an empty list.
  const assigneesInRun = Array.from(
    new Set(run.items.map((i) => i.assignedTo).filter((a): a is string => !!a && a.trim() !== '')),
  ).sort((a, b) => a.localeCompare(b));

  const search = searchFilter.trim().toLowerCase();
  const filtersActive = statusFilter.size > 0 || search !== '' || assigneeFilter !== '';
  const filteredItems = filtersActive
    ? run.items.filter((item) => {
        if (statusFilter.size > 0) {
          const statuses = itemStatusSet(item);
          if (!Array.from(statusFilter).some((s) => statuses.has(s))) return false;
        }
        if (assigneeFilter) {
          const assigned = item.assignedTo?.trim() ?? '';
          if (assigneeFilter === UNASSIGNED_FILTER ? assigned !== '' : assigned !== assigneeFilter) return false;
        }
        if (search) {
          const title = (item.snapshotTitle || item.testCase?.title || '').toLowerCase();
          const refId = (item.testCase?.refId ?? '').toLowerCase();
          if (!title.includes(search) && !refId.includes(search)) return false;
        }
        return true;
      })
    : run.items;

  const byFolder = filteredItems.reduce(
    (acc, item) => {
      const folderName = item.testCase?.folder?.name ?? 'Uncategorized';
      const key = String(item.snapshotFolderId ?? item.testCase?.folderId ?? 0);
      if (!acc[key]) acc[key] = { name: folderName, items: [] };
      acc[key].items.push(item);
      return acc;
    },
    {} as Record<string, { name: string; items: TestRunItem[] }>,
  );

  // Count each Examples row of a Scenario Outline as its own scenario, so a
  // run with an outline (2 sub-scenarios) + 1 plain scenario reports `total`
  // and `executed` as 3, not 2.
  const { total, executed, counts } = summarizeItemsExpanded(run.items);
  const integrationProvider = getIntegrationProvider(run);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-3">
        <div className="flex items-center gap-3 flex-wrap">
          {editingName ? (
            <input autoFocus value={nameVal} onChange={(e) => setNameVal(e.target.value)}
              onBlur={handleNameBlur}
              onKeyDown={(e) => { if (e.key === 'Enter') handleNameBlur(); if (e.key === 'Escape') { setNameVal(run.name); setEditingName(false); } }}
              className="text-2xl font-bold bg-transparent border-b-2 border-[var(--ring)] outline-none text-[var(--foreground)] flex-1" />
          ) : (
            <h1 className="text-2xl font-bold text-[var(--foreground)] cursor-pointer hover:opacity-80" onClick={() => setEditingName(true)} title="Click to edit">
              {run.name}
            </h1>
          )}
          {selectedExec && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                isCurrentSelected ? 'bg-[var(--surface-400)] text-[var(--muted-foreground)]' : 'bg-[var(--accent)]/10 text-[var(--accent)]'
              }`}
              data-testid="execution-badge"
            >
              Execution #{selectedExec.executionIndex}
              {!isCurrentSelected && ' (history)'}
            </span>
          )}
          {isCurrentSelected ? (
            <StatusDropdown
              value={run.status}
              options={statusOptions}
              onChange={handleStatusChange}
              triggerClassName="rounded-full px-3 py-1 text-sm font-medium border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] cursor-pointer"
              menuClassName="left-0"
              optionClassName={(opt) =>
                `w-full rounded px-2 py-1 text-left text-xs ${opt.value === run.status ? 'bg-[var(--surface-300)] text-[var(--foreground)]' : 'text-[var(--foreground)] hover:bg-[var(--surface-300)]'}`
              }
            />
          ) : (
            <span className="rounded-full px-3 py-1 text-sm font-medium border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]">
              {effectiveStatusOption?.label ?? effectiveStatus}
            </span>
          )}
          {run.executionMode === 'automated' && (
            integrationProvider === 'bamboo' ? (
              effectiveStatus === 'pending' ? (
                <Button type="button" size="xs" onClick={() => setBambooConfirmMode('rerun')} disabled={triggeringBamboo}>
                  {triggeringBamboo ? 'Running...' : 'Run Build'}
                </Button>
              ) : effectiveStatus === 'running' ? (
                <div className="flex items-center gap-2">
                  <Button type="button" size="xs" disabled>Run New Build</Button>
                  <Button type="button" size="xs" variant="secondary" disabled>Re Run Build</Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Button type="button" size="xs" onClick={() => setBambooConfirmMode('run-new')} disabled={triggeringBamboo}>
                    {triggeringBamboo && bambooConfirmMode === 'run-new' ? 'Running...' : 'Run New Build'}
                  </Button>
                  <Button type="button" size="xs" variant="secondary" onClick={() => setBambooConfirmMode('rerun')} disabled={triggeringBamboo || !run.bambooBuild}>
                    {triggeringBamboo && bambooConfirmMode === 'rerun' ? 'Running...' : 'Re Run Build'}
                  </Button>
                </div>
              )
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  onClick={handleDispatchGithub}
                  disabled={githubTriggerBusy || effectiveStatus === 'running' || effectiveStatus === 'ingesting'}
                  data-testid="github-dispatch-btn"
                >
                  {dispatchingGithub ? 'Dispatching...' : 'Trigger GitHub Build'}
                </Button>
                {/* Nothing to re-run until this build has been dispatched once. */}
                {!selectedNeverTriggered && (
                  <Button
                    type="button"
                    size="xs"
                    variant="secondary"
                    onClick={() => setGithubRerunConfirmOpen(true)}
                    disabled={githubTriggerBusy || !selectedExec || effectiveStatus === 'running' || effectiveStatus === 'ingesting'}
                    title={`Re-run Execution #${selectedExec?.executionIndex ?? ''} in place`}
                    data-testid="github-rerun-btn"
                  >
                    {rerunningGithub
                      ? 'Re-running...'
                      : `Re Run Build${selectedExec ? ` #${selectedExec.executionIndex}` : ''}`}
                  </Button>
                )}
              </div>
            )
          )}
        </div>

        {run.description && <p className="text-sm text-[var(--muted-foreground)]">{run.description}</p>}

        {/* An in-flight build has nothing to show yet — say what is happening so
            an empty result table does not read as a failure. The slot keeps its
            height whether or not the banner is showing, so switching between an
            in-flight build and a finished one does not shift the page. */}
        {run.executionMode === 'automated' && (
          <div className={BUILD_BANNER_SLOT} data-testid="build-in-flight-slot">
            {isBuildInFlight ? (
              <div
                className={BUILD_BANNER_BOX}
                role="status"
                data-testid="build-in-flight-banner"
              >
                <Spinner className="h-4 w-4 text-[var(--muted-foreground)]" />
                <span>
                  {effectiveStatus === 'ingesting'
                    ? `Receiving results for Execution #${selectedExec?.executionIndex ?? ''}…`
                    : `Execution #${selectedExec?.executionIndex ?? ''} dispatched${integrationProvider === 'bamboo' ? ' to Bamboo' : ' to GitHub'} — waiting for the build to report.`}
                </span>
                {selectedExec?.githubWorkflowUrl ? (
                  <a
                    href={selectedExec.githubWorkflowUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="font-semibold text-[var(--primary)] hover:underline"
                  >
                    View workflow run
                  </a>
                ) : integrationProvider !== 'bamboo' ? (
                  <span className="text-[var(--muted-foreground)]">Linking the workflow run…</span>
                ) : null}
                <span className="text-[var(--muted-foreground)]">This page refreshes automatically.</span>
              </div>
            ) : null}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 text-sm">
          <span className="text-[var(--muted-foreground)]"><strong>{executed}</strong>/{total} executed</span>
          {integrationProvider && (
            <span className="inline-flex items-center rounded-full bg-[var(--surface-400)] px-2 py-0.5 text-xs font-medium text-[var(--muted-foreground)]">
              Integration: {integrationProvider === 'bamboo' ? 'Bamboo' : 'GitHub'}
            </span>
          )}
          {run.bambooBuild?.buildNumber && (
            run.bambooBuild.buildUrl ? (
              <a
                href={run.bambooBuild.buildUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center rounded-full bg-[var(--surface-300)] px-2 py-0.5 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Bamboo #{run.bambooBuild.buildNumber}
              </a>
            ) : (
              <span className="inline-flex items-center rounded-full bg-[var(--surface-300)] px-2 py-0.5 text-xs font-medium text-[var(--muted-foreground)]">
                Bamboo #{run.bambooBuild.buildNumber}
              </span>
            )
          )}
          {EXEC_OPTIONS.filter((o) => o.value !== 'not_executed' && counts[o.value]).map((opt) => (
            <span key={opt.value} className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${opt.color}`}>
              {counts[opt.value]} {opt.label}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="xs"
            variant="secondary"
            disabled={syncingSnapshots}
            onClick={() => handleSyncSnapshots('all')}
          >
            {syncingSnapshots ? 'Syncing...' : 'Sync All'}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="secondary"
            disabled={syncingSnapshots}
            onClick={() => handleSyncSnapshots('not_executed_only')}
          >
            Sync Not Executed Only
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => setAddModalOpen(true)}
            data-testid="add-test-cases-btn"
          >
            + Add test cases
          </Button>
          {/* Automated runs open a new execution through their trigger button instead. */}
          {run.executionMode !== 'automated' && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => setStartExecConfirmOpen(true)}
              disabled={startingExecution}
              data-testid="start-execution-btn"
            >
              {startingExecution ? 'Starting…' : 'Start New Execution'}
            </Button>
          )}
        </div>
      </div>

      <ExecutionHistoryPanel
        runId={run.id}
        currentExecutionId={run.currentExecutionId ?? null}
        selectedExecutionId={selectedExec?.id ?? null}
        refreshToken={historyRefresh}
        onSelect={handleSelectExecution}
      />

      {/* Result filters — all of them in one bar, so none of it hides in the
          header metadata where it does not read as a control. */}
      <div className="space-y-2" data-testid="result-filters">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[var(--muted-foreground)]">Filter:</span>
          <input
            type="search"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Search title or ref ID…"
            aria-label="Search test cases"
            data-testid="result-search"
            className="w-56 rounded-[var(--rounded-md)] border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs text-[var(--foreground)] outline-none focus:border-[var(--ring)]"
          />
          {assigneesInRun.length > 0 && (
            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              aria-label="Filter by assignee"
              data-testid="result-assignee-filter"
              className="rounded-[var(--rounded-md)] border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs text-[var(--foreground)] outline-none focus:border-[var(--ring)]"
            >
              <option value="">Any assignee</option>
              <option value={UNASSIGNED_FILTER}>Unassigned</option>
              {assigneesInRun.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          )}
          {filtersActive && (
            <>
              <span className="text-xs text-[var(--muted-foreground)]" data-testid="filter-result-count">
                {filteredItems.length} of {run.items.length} test cases
              </span>
              <Button type="button" size="xs" variant="outline" onClick={clearFilters} data-testid="clear-filters-btn">
                Clear filters
              </Button>
            </>
          )}
        </div>

        {/* The counts you read are the counts you click. Every status the run
            actually contains is offered, Not Executed included. This row sits
            last in the bar and keeps a fixed height, so a build with more or
            fewer statuses than the previous one does not move anything. */}
        <div className={`flex flex-wrap items-center gap-2 ${STATUS_FILTER_ROW}`}>
          {EXEC_OPTIONS.filter((o) => counts[o.value]).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => toggleStatusFilter(opt.value)}
              aria-pressed={statusFilter.has(opt.value)}
              title={statusFilter.has(opt.value) ? `Stop filtering by ${opt.label}` : `Show only ${opt.label}`}
              data-testid={`status-filter-${opt.value}`}
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium transition-shadow ${opt.color} ${
                statusFilter.has(opt.value)
                  ? 'ring-2 ring-[var(--ring)] ring-offset-1 ring-offset-[var(--background)]'
                  : 'opacity-80 hover:opacity-100'
              }`}
            >
              {counts[opt.value]} {opt.label}
            </button>
          ))}
        </div>
      </div>

      {resultsLocked && (
        <p
          className="rounded-[var(--rounded-md)] border border-[var(--border)] bg-[var(--surface-200)] px-3 py-2 text-xs text-[var(--muted-foreground)]"
          data-testid="results-locked-notice"
        >
          Results on this run are reported by the automation pipeline and cannot be edited by hand. Notes,
          assignees and attachments are still yours to change.
        </p>
      )}

      {filtersActive && filteredItems.length === 0 && (
        <p className="text-sm text-[var(--muted-foreground)]" data-testid="no-filter-matches">
          No test cases match the current filters.
        </p>
      )}

      {/* Items grouped by folder */}
      {Object.entries(byFolder).map(([folderId, group]) => (
        <div key={folderId} className="space-y-2">
          <h2 className="text-[var(--caption)] font-semibold text-[var(--ink)]">{group.name}</h2>
          <div className="space-y-1.5">
            {group.items.map((item) => <ItemRow key={item.id} runId={run.id} item={item} onUpdate={handleItemUpdate} onDelete={handleItemDeleteClick} embeddedMap={embeddedMap} projectMembers={projectMembers} buildQuery={buildQuery} resultsLocked={resultsLocked} />)}
          </div>
        </div>
      ))}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deletingItemId !== null}
        title="Remove Test Case"
        description="Are you sure you want to remove this test case from the run? This cannot be undone."
        confirmLabel="Remove"
        onConfirm={handleItemDeleteConfirm}
        onCancel={() => setDeletingItemId(null)}
      />

      <ConfirmDialog
        open={syncModeToConfirm !== null}
        title="Sync Test Snapshots"
        description={syncModeToConfirm === 'all'
          ? 'Sync all snapshots to the latest test cases and reset execution results. This will remove current execution artifacts and statuses for this run.'
          : 'Sync snapshots only for items that are currently not executed. Executed results remain unchanged.'}
        confirmLabel={syncModeToConfirm === 'all' ? 'Sync All' : 'Sync Not Executed'}
        onConfirm={handleSyncSnapshotsConfirm}
        onCancel={() => setSyncModeToConfirm(null)}
      />

      <ConfirmDialog
        open={bambooConfirmMode !== null}
        title={bambooConfirmMode === 'run-new' ? 'Queue New Bamboo Build' : 'Queue Bamboo Rerun'}
        description={bambooConfirmMode === 'run-new'
          ? `This will queue a new Bamboo build as a new execution of this run. Current results are kept as Execution #${selectedExec?.executionIndex ?? ''} in the build history, and the new execution starts with the latest test-case content.`
          : `This will queue Bamboo again for Execution #${selectedExec?.executionIndex ?? ''}. Its current results will be reset and overwritten by the new build's results.`}
        confirmLabel={bambooConfirmMode === 'run-new' ? 'Run New Build' : 'Re Run Build'}
        onConfirm={handleBambooConfirm}
        onCancel={() => setBambooConfirmMode(null)}
      />

      <ConfirmDialog
        open={githubRerunConfirmOpen}
        title="Re Run GitHub Build"
        description={`This will dispatch the workflow again for Execution #${selectedExec?.executionIndex ?? ''} without creating a new execution. Its current results will be reset and overwritten by the new build's results.`}
        confirmLabel="Re Run Build"
        onConfirm={handleRerunGithubConfirm}
        onCancel={() => setGithubRerunConfirmOpen(false)}
      />

      <ConfirmDialog
        open={startExecConfirmOpen}
        title="Start New Execution"
        description={`Current results are kept as Execution #${selectedExec?.executionIndex ?? ''} in the build history. A new execution starts with the latest test-case content and all results reset.`}
        confirmLabel="Start New Execution"
        onConfirm={handleStartExecutionConfirm}
        onCancel={() => setStartExecConfirmOpen(false)}
      />

      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs text-[var(--foreground)] shadow-lg">
          {toastMessage}
        </div>
      )}

      {toastError && (
        <div className="fixed bottom-5 right-5 z-50 rounded-md border border-[var(--destructive)]/40 bg-[var(--destructive)]/10 px-3 py-2 text-xs text-[var(--destructive)] shadow-lg">
          {toastError}
        </div>
      )}

      <AddTestCasesModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        run={run}
        onAdd={handleAddItems}
      />
    </div>
  );
}
