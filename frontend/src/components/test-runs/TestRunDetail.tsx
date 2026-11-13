'use client';

import { Badge } from '@/components/ui/Badge';

import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  Circle,
  CheckCircle2,
  XCircle,
  ArrowRight,
  AlertTriangle,
  MoreHorizontal,
} from 'lucide-react';
import type { TestRun, TestRunItem, TestRunArtifact, TestRunExecution, ExecutionStatus, TestRunStatus, StepStatus, StepExecutionStatus, Folder, SnapshotStep, GithubDispatchScheduleExecution, TestRunAutomationConfiguration } from '@/types';
import { normalizeExecutionLayout } from '@/types';
import { getTestCaseSourceState, TEST_RUN_ATTACHMENT_EXTENSIONS, MAX_TEST_RUN_ATTACHMENT_BYTES, TEST_RUN_STATUS_LABELS, buildStepEvidenceKey, formatGithubDispatchScheduleLastFire, isActiveGithubBuildStatus, normalizeStepEvidenceName, parseStepStatuses } from '@testsaurus/shared';
import { testRunsApi } from '@/lib/api/test-runs';
import { testCasesApi } from '@/lib/api/test-cases';
import { usersApi } from '@/lib/api/users';
import type { ProjectMember } from '@/lib/api/users';
import { parseSteps, parseStepsWithTables, colorizeStep, expandEmbeddedCalls, summarizeItemsExpanded, deriveOutlineParentStatus, extractSnapshotContent } from '@/lib/gherkin';
import type { ExpandedStep } from '@/lib/gherkin';
import {
  buildDisplayEntries,
  executableItems as selectExecutableItems,
  isOutlineParentItem,
  itemMatchesFilters,
  type DisplayEntry,
} from '@/lib/test-run-items';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import JiraCommentModal from './JiraCommentModal';
import AddTestCasesModal from './AddTestCasesModal';
import { Scope } from '@/lib/scopes';
import { useHasScope } from '@/lib/useProjectScope';
import ExecutionHistoryPanel from './ExecutionHistoryPanel';
import IngestDiagnostics from './IngestDiagnostics';
import AutomationConfigurationPanel from './AutomationConfigurationPanel';
import GithubDispatchSchedulePanel from './GithubDispatchSchedulePanel';
import ExecutionFailureDetails from './ExecutionFailureDetails';
import TestRunMeasurement from './TestRunMeasurement';
import TestRunPageTabs from './TestRunPageTabs';
import TestRunGherkinErrorMessage from './TestRunGherkinErrorMessage';
import TestCaseRefTitle, { formatTestCaseRefTitle } from '@/components/test-cases/TestCaseRefTitle';
import {
  AutomatedBuildStatus,
  AutomatedRunActions,
  executionHasAllureSource,
  ManualRunActions,
} from './TestRunModeSections';
import { getTestRunCapabilities, getTestRunIntegrationProvider } from './test-run-mode';
import { isAutomatedRunInFlight, useAutomatedRunPolling } from './useAutomatedRunPolling';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';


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
  { value: 'error', label: 'Error', color: 'bg-[var(--destructive)]/10 text-[var(--destructive)]' },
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

const RUN_STATUS_OPTIONS: { value: TestRunStatus; label: string }[] = (
  ['created', 'pending', 'running', 'ingesting', 'partial', 'timed_out', 'failed', 'stopping', 'cancelled', 'not_started', 'in_progress', 'completed'] as const
).map((value) => ({ value, label: TEST_RUN_STATUS_LABELS[value] }));

function runStatusLabel(status: TestRunStatus): string {
  return RUN_STATUS_OPTIONS.find((opt) => opt.value === status)?.label ?? status;
}

function StatusDropdown<T extends string>({
  value,
  options,
  displayOptions,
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
  /** Resolves trigger label/icon when the current value is not in `options` (e.g. locked aggregate statuses). */
  displayOptions?: { value: T; label: string; color?: string; icon?: React.ComponentType<{ className?: string }> }[];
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

  const triggerLookup = displayOptions ?? options;
  const selected = triggerLookup.find((o) => o.value === value);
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

/** `accept` attribute for the file pickers — same list the API enforces. */
const ATTACHMENT_ACCEPT = TEST_RUN_ATTACHMENT_EXTENSIONS.join(',');
const ATTACHMENT_MAX_MB = Math.floor(MAX_TEST_RUN_ATTACHMENT_BYTES / 1024 / 1024);

/**
 * Mirror of the server-side allowlist so a rejected file is caught before it is
 * uploaded. The API check is the one that counts; this only saves a round trip
 * and gives a clearer message.
 */
function attachmentRejectionReason(file: File): string | null {
  const dot = file.name.lastIndexOf('.');
  const ext = dot === -1 ? '' : file.name.slice(dot).toLowerCase();
  if (!ext || !(TEST_RUN_ATTACHMENT_EXTENSIONS as readonly string[]).includes(ext)) {
    return `${ext || 'That file type'} is not allowed. Accepted: ${TEST_RUN_ATTACHMENT_EXTENSIONS.join(', ')}`;
  }
  if (file.size > MAX_TEST_RUN_ATTACHMENT_BYTES) {
    return `${file.name} is larger than the ${ATTACHMENT_MAX_MB}MB limit`;
  }
  return null;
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

function deriveManualRunStatusFromItems(items: TestRunItem[]): TestRunStatus {
  const leaves = selectExecutableItems(items);
  if (!leaves.length) return 'not_started';
  const notExecutedCount = leaves.filter((item) => item.executionStatus === 'not_executed').length;
  if (notExecutedCount === leaves.length) return 'not_started';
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

const TEXT_MIME_TYPES = new Set(['text/plain', 'text/csv', 'application/json', 'text/xml', 'application/xml']);

function ArtifactRow({ artifact, onDelete }: { artifact: TestRunArtifact; onDelete: (id: number) => void }) {
  // Issue #96: the same-origin proxy route, not the API directly. The API now
  // requires a bearer token and project membership, and neither can ride along on
  // an <img src> or an <a download>; the proxy adds them from the session cookie.
  const url = `/api/artifacts/${artifact.storedName}`;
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
        <button type="button" aria-label={`Delete attachment ${artifact.originalName}`} onClick={() => onDelete(artifact.id)} className="text-[var(--muted-foreground)] hover:text-[var(--destructive)] shrink-0">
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
                <button type="button" aria-label="Close attachment preview" onClick={() => setTextViewer(false)} className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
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

export function ItemRow({ runId, item, onUpdate, onDelete, embeddedMap, defaultExpanded = false, hideDelete = false, nested = false, projectMembers = [], buildQuery = '', resultsLocked = false }: {
  item: TestRunItem;
  runId: number;
  /** Query string ('?build=N' or '') appended to execution-page links so the selected build survives navigation. */
  buildQuery?: string;
  nested?: boolean;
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
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [attachmentsOpen, setAttachmentsOpen] = useState(true);
  const [dragOverStepIdx, setDragOverStepIdx] = useState<number | null>(null);
  const [jiraModalOpen, setJiraModalOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const stepFileRefs = useRef<Record<number, HTMLInputElement | null>>({});

  // A trashed or purged source still shows its execution-time content; only the
  // link to the live case is withheld, since that case is no longer browsable.
  const sourceState = getTestCaseSourceState(item);
  const sourceDeleted = sourceState !== 'live';
  const tc = item.testCase;
  const displayTitle = item.snapshotTitle || tc?.title || 'Untitled test case';
  const rowRefId = item.tcRefId ?? tc?.refId ?? null;
  const isOutlineChild = item.parentOutlineId != null;

  const hasSnapshotStepsList = item.snapshotStepsList && item.snapshotStepsList.length > 0;
  const snapshotStepsList = (item.snapshotStepsList ?? []) as SnapshotStep[];

  const rawContent = extractSnapshotContent(item.snapshotSteps) || tc?.content || '';
  const snapshotContent = !hasSnapshotStepsList ? rawContent : '';
  const displayContent = hasSnapshotStepsList ? '' : snapshotContent;

  const folder = tc?.folder;
  const currentBackground = nearestBackground(folder ?? undefined);
  const bg = item.snapshotBackground
    ? { background: item.snapshotBackground, folderName: currentBackground?.folderName ?? 'execution snapshot' }
    : !resultsLocked
      ? currentBackground
      : null;
  const bgSteps: ExpandedStep[] = bg ? parseStepsWithTables(bg.background).map((s) => ({ text: s.text, table: s.table, docString: s.docString })) : [];

  const parsedStepsFromList: ExpandedStep[] = hasSnapshotStepsList
    ? snapshotStepsList.map((s) => ({ text: s.text, table: s.table, docString: s.docString }))
    : [];
  const parsedStepsFromContent = displayContent ? parseStepsWithTables(displayContent) : [];
  const expandedScenarioSteps: ExpandedStep[] = expandEmbeddedCalls(
    hasSnapshotStepsList ? parsedStepsFromList : parsedStepsFromContent,
    embeddedMap,
  );
  const totalSteps = bgSteps.length + expandedScenarioSteps.length;

  const stepStatuses = parseStepStatuses(item.stepStatuses);
  const doneCount = stepStatuses.filter((s) => s.status !== 'not_executed').length;
  const displayedSteps = [...bgSteps, ...expandedScenarioSteps];
  const displayedStepKeys: string[] = [];
  const displayedOccurrences = new Map<string, number>();
  const displayedNameCounts = new Map<string, number>();
  for (const step of displayedSteps) {
    const normalized = normalizeStepEvidenceName(step.text);
    const occurrence = displayedOccurrences.get(normalized) ?? 0;
    displayedOccurrences.set(normalized, occurrence + 1);
    displayedNameCounts.set(normalized, (displayedNameCounts.get(normalized) ?? 0) + 1);
    displayedStepKeys.push(buildStepEvidenceKey(step.text, occurrence));
  }

  const evidenceStillMatches = (entry: StepStatus) => !!entry.stepKey &&
    entry.stepIdentityCount === displayedNameCounts.get(normalizeStepEvidenceName(entry.stepName ?? ''));

  const getStepStatus = (index: number): StepExecutionStatus => {
    const entry = stepStatuses.find((s) => evidenceStillMatches(s) && s.stepKey === displayedStepKeys[index])
      ?? stepStatuses.find((s) => !s.stepKey && s.index === index);
    return entry?.status ?? 'not_executed';
  };

  const getStepEvidence = (index: number) => stepStatuses.find((s) => evidenceStillMatches(s) && s.stepKey === displayedStepKeys[index]);
  const unmatchedStepEvidence = stepStatuses.filter((s) => s.stepKey && !evidenceStillMatches(s));

  const handleStepStatus = async (index: number, clicked: StepExecutionStatus) => {
    if (resultsLocked) return;
    const current = getStepStatus(index);
    const newStatus: StepExecutionStatus = current === clicked ? 'not_executed' : clicked;

    const updated: StepStatus[] = stepStatuses.filter((s) => s.index !== index);
    if (newStatus !== 'not_executed') {
      updated.push({ index, status: newStatus });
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

const handleStatusChange = async (status: ExecutionStatus) => {
    if (resultsLocked) return;
    const prevStatus = item.executionStatus;
    onUpdate(item.id, { itemPatch: { executionStatus: status } });
    try {
      const res = await testRunsApi.updateItem(runId, item.id, { executionStatus: status });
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
    const rejection = attachmentRejectionReason(file);
    if (rejection) {
      setUploadError(rejection);
      setExpanded(true);
      return;
    }
    setUploadError(null);
    if (stepIndex !== undefined) setUploadingStepIdx(stepIndex);
    else setUploading(true);
    try {
      const res = await testRunsApi.uploadArtifact(item.id, file, stepIndex);
      onUpdate(item.id, { itemPatch: { artifacts: [...item.artifacts, res.data] } });
    } catch (err) {
      // A silent failure here reads as "nothing happened" — say what went wrong.
      const message = err instanceof Error && err.message ? err.message : 'Upload failed. Please try again.';
      setUploadError(message);
      setExpanded(true);
    }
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
  const artifactEvidenceStillMatches = (artifact: TestRunArtifact) => {
    if (!artifact.stepKey) return false;
    const name = artifact.stepKey.slice(0, artifact.stepKey.lastIndexOf('#'));
    return artifact.stepIdentityCount === displayedNameCounts.get(name);
  };
  const itemArtifacts = item.artifacts.filter((a) => a.stepIndex === null || a.stepIndex === undefined || (a.stepKey && !artifactEvidenceStillMatches(a)));

  const renderSteps = (steps: ExpandedStep[], indexOffset: number, isBackground: boolean) => {
    return steps.map((step, i) => {
      const globalIdx = indexOffset + i;
      const status = getStepStatus(globalIdx);
      const evidence = getStepEvidence(globalIdx);
      const stepArtifacts = item.artifacts.filter((a) => a.stepKey
        ? artifactEvidenceStillMatches(a) && a.stepKey === displayedStepKeys[globalIdx]
        : a.stepIndex === globalIdx);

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
            status === 'error' ? 'border-l-2 border-l-[var(--destructive)]' :
            status === 'skipped' ? 'border-l-2 border-l-[var(--gold)]' :
            'border-l-2 border-l-transparent'
          }`}>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono leading-5">
                <StepLine step={step.text} />
              </code>
              <div className="flex items-center gap-1 shrink-0">
                {status === 'error' && <span className="rounded bg-[var(--destructive)]/10 px-1 text-xs text-[var(--destructive)]">Error</span>}
                {STEP_STATUS_BUTTONS.map((btn) => (
                  <button
                    key={btn.value}
                    data-testid={`step-status-${item.id}-${globalIdx}-${btn.value}`}
                    type="button"
                    onClick={() => handleStepStatus(globalIdx, btn.value)}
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
                  accept={ATTACHMENT_ACCEPT}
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
            <ExecutionFailureDetails message={evidence?.message} trace={evidence?.trace}
              className="pl-2" summaryClassName="text-[var(--destructive)]" />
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

  const queryParts = [
    item.parentOutlineId != null ? `item=${item.id}` : '',
    buildQuery ? buildQuery.replace(/^\?/, '') : '',
  ].filter(Boolean);
  const queryString = queryParts.length ? `?${queryParts.join('&')}` : '';
  const executionPageHref = tc && !sourceDeleted
    ? `/projects/${tc.projectId}/test-runs/${item.testRunId}/test-cases/${tc.id}${queryString}`
    : null;

  return (
    <div className={`border border-[var(--border)] rounded-lg overflow-visible ${nested ? 'ml-4' : ''}`}>
      {/* Collapsed row */}
      <div className="flex items-start gap-3 px-3 py-2 bg-[var(--card)]">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-label={expanded ? `Collapse ${displayTitle}` : `Expand ${displayTitle}`}
          data-testid={`expand-item-${item.id}`}
          className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] shrink-0"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform ${expanded ? 'rotate-90' : ''}`}>
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
        {tc && !sourceDeleted ? (
          <Link
            href={`/projects/${tc.projectId}/test-cases/${tc.id}`}
            className="flex flex-1 min-w-0 group"
            title={formatTestCaseRefTitle(rowRefId ?? `#${tc.id}`, displayTitle)}
          >
            <TestCaseRefTitle
              reference={rowRefId ?? `#${tc.id}`}
              title={displayTitle}
              titleLines="full"
              showTooltip={false}
              referenceClassName={`transition-colors group-hover:text-[var(--accent)] ${isOutlineChild ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]'}`}
              titleClassName={`text-sm transition-colors group-hover:text-[var(--accent)] ${isOutlineChild ? 'text-[var(--muted-foreground)]' : 'text-[var(--foreground)]'}`}
            />
          </Link>
        ) : (
          <div className="flex flex-1 min-w-0">
            <TestCaseRefTitle
              reference={rowRefId ?? 'Unknown'}
              title={displayTitle}
              titleLines="full"
              titleClassName="text-sm text-[var(--muted-foreground)]"
            />
          </div>
        )}
        {sourceDeleted && (
          <Badge
            variant="outline"
            data-testid={`source-deleted-${item.id}`}
            title={sourceState === 'trashed'
              ? 'The source test case is in Trash. This item keeps the content it ran with.'
              : 'The source test case was permanently deleted. This item keeps the content it ran with.'}
          >
            Source deleted
          </Badge>
        )}
        {totalSteps > 0 && (
          <span className="hidden sm:inline text-xs text-[var(--muted-foreground)] shrink-0" data-testid={`step-progress-${item.id}`}>
            {doneCount > 0 ? `${doneCount}/${totalSteps} steps` : `${totalSteps} steps`}
          </span>
        )}

        <AssigneeSelect
          value={item.assignedTo ?? ''}
          members={projectMembers}
          onSave={handleAssignedTo}
          className="hidden sm:block w-28"
        />

        {item.executionStatus === 'passed' && (item.retryCount ?? 0) > 0 && <Badge title="Earlier failure evidence is available in attempt history">Passed after rerun</Badge>}
        <StatusDropdown
          value={item.executionStatus}
          options={SUB_SCENARIO_EXEC_OPTIONS.map((opt) => ({
            ...opt,
            icon: EXEC_STATUS_ICONS[opt.value],
          }))}
          displayOptions={EXEC_OPTIONS.map((opt) => ({
            ...opt,
            icon: EXEC_STATUS_ICONS[opt.value],
          }))}
          onChange={handleStatusChange}
          testId={`item-status-${item.id}`}
          disabled={resultsLocked}
          disabledTitle={LOCKED_RESULT_HINT}
          triggerClassName={`rounded-full border border-[var(--border-medium)] px-2 py-0.5 text-xs font-medium cursor-pointer flex items-center gap-1 ${statusOpt.color}`}
          optionClassName={(opt) =>
            `w-full rounded px-2 py-1 text-left text-xs flex items-center gap-1 ${opt.value === item.executionStatus ? opt.color : 'text-[var(--foreground)] hover:bg-[var(--surface-300)]'}`
          }
        />

        <button type="button" onClick={() => { setExpanded(true); fileRef.current?.click(); }} className="flex items-center gap-1 text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)] hover:text-[var(--foreground)] shrink-0" title="Upload artifact" aria-label="Upload artifact">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
          </svg>
          {item.artifacts.length > 0 && <span>{item.artifacts.length}</span>}
        </button>
        <button
          type="button"
          onClick={() => setJiraModalOpen(true)}
          aria-label={item.jiraPostedAt ? 'Re-post to JIRA' : 'Post to JIRA'}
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
        {tc && executionPageHref && (
          <Link
            href={executionPageHref}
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
        <input ref={fileRef} type="file" accept={ATTACHMENT_ACCEPT} className="hidden" onChange={handleItemFileChange} />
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
              {bg && bgSteps.length > 0 && (
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-[var(--thinking)] mb-1">
                    Background
                    <span className="font-normal text-[var(--thinking)]/70 ml-1">· from {bg.folderName}</span>
                  </p>
                  {renderSteps(bgSteps, 0, true)}
                </div>
              )}
              {expandedScenarioSteps.length > 0 && (
                <div className="space-y-0.5 mt-1">
                  {renderSteps(expandedScenarioSteps, bgSteps.length, false)}
                </div>
              )}
            </div>
          )}

          {/* Execution details */}
          {(item.errorLog || item.errorStack || unmatchedStepEvidence.length > 0) && (
            <div className="rounded border border-[var(--border)] bg-[var(--card)] p-2 space-y-1" data-testid={`scenario-error-${item.id}`}>
              <p className="text-xs font-medium text-[var(--foreground)]">Execution details</p>
              <ExecutionFailureDetails message={item.errorLog} trace={item.errorStack} />
              {unmatchedStepEvidence.map((step, index) => (
                <div key={`${step.stepKey}-${index}`} className="text-xs whitespace-pre-wrap text-[var(--muted-foreground)]">
                  <p>{step.allureStatus ?? step.status}: {step.stepName}</p>
                  <ExecutionFailureDetails message={step.message} trace={step.trace}
                    summaryClassName="text-[var(--muted-foreground)]" />
                </div>
              ))}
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
            {uploadError && (
              <p className="text-xs text-[var(--destructive)]">{uploadError}</p>
            )}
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
                  <span className="block mt-1 text-[var(--muted-foreground)]">
                    {TEST_RUN_ATTACHMENT_EXTENSIONS.join(', ')} · up to {ATTACHMENT_MAX_MB}MB
                  </span>
                </div>
                {uploadError && (
                  <p
                    className="mt-1 rounded border border-[var(--destructive)]/40 bg-[var(--destructive)]/10 px-2 py-1 text-xs text-[var(--destructive)]"
                    data-testid="upload-error"
                    role="alert"
                  >
                    {uploadError}
                  </p>
                )}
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

type ItemUpdateHandler = (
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

function OutlineGroupRow({
  parent,
  children,
  runId,
  onUpdate,
  embeddedMap,
  projectMembers,
  buildQuery,
  resultsLocked,
}: {
  parent: TestRunItem;
  children: TestRunItem[];
  runId: number;
  onUpdate: ItemUpdateHandler;
  embeddedMap: Map<string, string[]>;
  projectMembers: ProjectMember[];
  buildQuery: string;
  resultsLocked: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const sourceDeleted = getTestCaseSourceState(parent) !== 'live';
  const tc = parent.testCase;
  const displayTitle = parent.snapshotTitle || tc?.title || 'Untitled test case';
  const statusOpt = EXEC_OPTIONS.find((o) => o.value === parent.executionStatus) ?? EXEC_OPTIONS[0];
  const executedCount = children.filter((child) => child.executionStatus !== 'not_executed').length;

  return (
    <div className="space-y-1.5" data-testid={`outline-group-${parent.id}`}>
      <div className="flex items-start gap-3 px-3 py-2 bg-[var(--card)] border border-[var(--border)] rounded-lg">
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-label={expanded ? `Collapse ${displayTitle}` : `Expand ${displayTitle}`}
          data-testid={`expand-outline-${parent.id}`}
          className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] shrink-0"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform ${expanded ? 'rotate-90' : ''}`}>
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
        {tc && !sourceDeleted ? (
          <Link
            href={`/projects/${tc.projectId}/test-cases/${tc.id}`}
            className="flex flex-1 min-w-0 group"
            title={formatTestCaseRefTitle(tc.refId ?? `#${tc.id}`, displayTitle)}
          >
            <TestCaseRefTitle
              reference={tc.refId ?? `#${tc.id}`}
              title={displayTitle}
              titleLines="full"
              showTooltip={false}
              referenceClassName="transition-colors group-hover:text-[var(--accent)]"
              titleClassName="text-sm transition-colors group-hover:text-[var(--accent)]"
            />
          </Link>
        ) : (
          <div className="flex flex-1 min-w-0">
            <TestCaseRefTitle reference="Unknown" title={displayTitle} titleLines="full" titleClassName="text-sm text-[var(--muted-foreground)]" />
          </div>
        )}
        <span className="hidden sm:inline text-xs text-[var(--muted-foreground)] shrink-0">
          {executedCount}/{children.length} scenarios
        </span>
        <span className="hidden sm:inline text-xs text-[var(--muted-foreground)] shrink-0">Aggregated</span>
        <span
          className={`rounded-full border border-[var(--border-medium)] px-2 py-0.5 text-xs font-medium shrink-0 ${statusOpt.color}`}
          data-testid={`outline-status-${parent.id}`}
          title="Derived from example rows"
        >
          {statusOpt.label}
        </span>
      </div>
      {expanded && children.map((child) => (
        <ItemRow
          key={child.id}
          runId={runId}
          item={child}
          onUpdate={onUpdate}
          onDelete={() => {}}
          embeddedMap={embeddedMap}
          nested
          hideDelete
          projectMembers={projectMembers}
          buildQuery={buildQuery}
          resultsLocked={resultsLocked}
        />
      ))}
    </div>
  );
}

// ─── Main component ────────────────────────────────────────────────────────────

export default function TestRunDetail({ run: initialRun }: { run: TestRun }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [run, setRun] = useState<TestRun>(initialRun);
  const capabilities = getTestRunCapabilities(run);
  const canWriteRuns = useHasScope(Scope.WRITE_TEST_RUNS);
  const [addConfiguration, setAddConfiguration] = useState<TestRunAutomationConfiguration | null>(null);
  const resultsLocked = !capabilities.canEditResults;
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
  const [stoppingGithub, setStoppingGithub] = useState(false);
  const dispatchLock = useRef(false);
  const rerunLock = useRef(false);
  const stopLock = useRef(false);
  const [watchingGithubRerun, setWatchingGithubRerun] = useState(false);
  const [githubRerunWatchBaseline, setGithubRerunWatchBaseline] = useState<number | null>(null);
  const [githubRerunConfirmOpen, setGithubRerunConfirmOpen] = useState(false);
  const [syncingSnapshots, setSyncingSnapshots] = useState(false);
  const [settingsVersion, setSettingsVersion] = useState<number | null>(null);
  const [syncModeToConfirm, setSyncModeToConfirm] = useState<'all' | 'not_executed_only' | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);
  /** Persistent inline error for a blocked start/build action; cleared by dismissal, a new attempt or success. */
  const [actionError, setActionError] = useState<string | null>(null);

  // ─── Result filters ─────────────────────────────────────────────────────────
  // Empty set = no status filter (show everything), so a fresh run is unfiltered.
  const [statusFilter, setStatusFilter] = useState<Set<string>>(() => new Set());
  const [searchFilter, setSearchFilter] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'scenarios' | 'outlines'>('all');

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
    setTypeFilter('all');
  }, []);

  const showErrorToast = (message: string) => {
    setToastError(message);
    setTimeout(() => setToastError(null), 8000);
  };

  const showActionError = (message: string) => {
    setActionError(message);
    showErrorToast(message);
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
        setRun((r) => ({ ...r, items: execution.items ?? [] }));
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

  const pollAutomatedRun = useCallback(async () => {
    try {
      const statuses = [selectedExec?.status, run.status];
      const inFlight = statuses.some((status) => status != null && isActiveGithubBuildStatus(status));
      const res = inFlight ? await testRunsApi.syncGithub(run.id) : await testRunsApi.get(run.id);
      const viewingHistorical = selectedExec != null && selectedExec.id !== res.data.currentExecutionId;
      if (!viewingHistorical) {
        setRun(res.data);
        setSelectedExec(res.data.currentExecution ?? null);
      } else {
        const executionResponse = await testRunsApi.getExecution(run.id, selectedExec.id);
        setRun((current) => ({
          ...current,
          status: res.data.status,
          currentExecutionId: res.data.currentExecutionId,
          currentExecution: res.data.currentExecution,
        }));
        setSelectedExec(executionResponse.data);
      }
      setHistoryRefresh((n) => n + 1);
    } catch {
      // Transient failures are retried on the next polling interval.
    }
  }, [run.id, run.status, selectedExec]);

  const recoverWorkflowLink = useCallback(async () => {
    try {
      const res = await testRunsApi.syncGithub(run.id);
      const viewingHistorical = selectedExec != null && selectedExec.id !== res.data.currentExecutionId;
      if (!viewingHistorical) {
        setRun(res.data);
        setSelectedExec(res.data.currentExecution ?? null);
      } else if (selectedExec) {
        const executionResponse = await testRunsApi.getExecution(run.id, selectedExec.id);
        setSelectedExec(executionResponse.data);
      }
    } catch (error: any) {
      showErrorToast(error?.message || 'Could not refresh the workflow link. The GitHub run name must match this build.');
    }
  }, [run.id, selectedExec]);

  const handleScheduleTriggerComplete = useCallback(async (execution: GithubDispatchScheduleExecution) => {
    const message = formatGithubDispatchScheduleLastFire(execution);
    if (execution.status === 'failed') {
      showErrorToast(message);
      return;
    }
    if (execution.result?.skipped) {
      setToastMessage(message);
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }
    await pollAutomatedRun();
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 4000);
  }, [pollAutomatedRun]);

  useEffect(() => {
    if (!watchingGithubRerun || githubRerunWatchBaseline == null) return;
    const accepted = selectedExec?.lastAcceptedGithubRunAttempt;
    if (typeof accepted === 'number' && accepted > githubRerunWatchBaseline) {
      setWatchingGithubRerun(false);
      setGithubRerunWatchBaseline(null);
    }
  }, [githubRerunWatchBaseline, selectedExec?.lastAcceptedGithubRunAttempt, watchingGithubRerun]);

  const runBuildInFlight = isActiveGithubBuildStatus(run.status);
  useAutomatedRunPolling({
    enabled: run.executionMode === 'automated',
    status: runBuildInFlight ? run.status : (selectedExec?.status ?? run.status),
    onPoll: pollAutomatedRun,
    watchGithubRerun: watchingGithubRerun && isCurrentSelected,
  });

  const applyNewCurrentRun = (nextRun: TestRun) => {
    setRun(nextRun);
    setSelectedExec(nextRun.currentExecution ?? null);
    setHistoryRefresh((n) => n + 1);
    if (buildParam) updateBuildParam(null);
  };

  const handleStartExecutionConfirm = async () => {
    setActionError(null);
    setStartingExecution(true);
    try {
      const res = await testRunsApi.startExecution(run.id);
      applyNewCurrentRun(res.data);
      setToastMessage(`Started Execution #${res.data.currentExecution?.executionIndex ?? ''} — previous results are kept in the build history.`);
      setTimeout(() => setToastMessage(null), 3000);
    } catch (e: any) {
      showActionError(e.message || 'Failed to start a new execution');
    } finally {
      setStartingExecution(false);
      setStartExecConfirmOpen(false);
    }
  };

  const showSuccessToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleAddItems = async (ids: number[], jobId?: string) => {
    if (run.executionMode === 'automated') {
      await handleAddAutomationAssignments(ids, jobId);
      return;
    }
    try {
      const res = await testRunsApi.addItems(run.id, ids, selectedExec?.id);
      if (res.data.length === 0) {
        showSuccessToast('Selected test cases are already in this run');
        return;
      }
      setRun((r) => {
        // Merge by id so a response that repeats existing rows never duplicates them.
        const known = new Set(r.items.map((item) => item.id));
        const items = [...r.items, ...res.data.filter((item) => !known.has(item.id))];
        const status = r.executionMode === 'manual' ? deriveManualRunStatusFromItems(items) : r.status;
        return { ...r, status, items };
      });
    } catch (e: any) {
      showErrorToast(e.message || 'Failed to add test cases to run');
    }
  };

  // Automated membership lives in the saved settings and only reaches the next build.
  const openAddModal = async () => {
    if (run.executionMode === 'automated') {
      try {
        const res = await testRunsApi.getAutomationConfiguration(run.id);
        setAddConfiguration(res.data);
      } catch (e: any) {
        showErrorToast(e.message || 'Failed to load the run settings');
        return;
      }
    }
    setAddModalOpen(true);
  };

  const handleAddAutomationAssignments = async (ids: number[], jobId?: string) => {
    if (!jobId || !addConfiguration) return;
    try {
      const res = await testRunsApi.addAutomationAssignments(run.id, {
        jobId,
        refs: ids.map((testCaseId) => ({ testCaseId })),
        expectedVersion: addConfiguration.version,
      });
      const jobName = res.data.executionLayout
        ? normalizeExecutionLayout(res.data.executionLayout).jobs.find((job) => job.id === jobId)?.name
        : undefined;
      setSettingsVersion(res.data.version);
      setAddConfiguration(res.data);
      showSuccessToast(`Added ${ids.length} test case${ids.length === 1 ? '' : 's'} to ${jobName ?? 'the job'}. They run in the next build.`);
    } catch (e: any) {
      showErrorToast(e.message || 'Failed to add test cases to the next build');
      // A stale version means the settings changed underneath us: reload them.
      testRunsApi.getAutomationConfiguration(run.id).then((r) => setAddConfiguration(r.data)).catch(() => {});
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
    testCasesApi.listEmbeddedStepSource(run.projectId).then((r) => {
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

  const refreshSettingsVersion = useCallback(() => {
    if (run.executionMode !== 'automated') return;
    testRunsApi.getAutomationConfiguration(run.id)
      .then((r) => setSettingsVersion(r.data.version))
      .catch(() => {});
  }, [run.executionMode, run.id]);

  useEffect(() => {
    refreshSettingsVersion();
  }, [refreshSettingsVersion]);

  const handleAutomationConfigurationSaved = async () => {
    refreshSettingsVersion();
    const response = await testRunsApi.get(run.id);
    const refreshed = response.data;
    if (isCurrentSelected) {
      setRun(refreshed);
      setSelectedExec(refreshed.currentExecution ?? null);
    } else if (selectedExec) {
      const executionResponse = await testRunsApi.getExecution(run.id, selectedExec.id);
      const execution = executionResponse.data;
      setRun((current) => ({
        ...current,
        name: refreshed.name,
        description: refreshed.description,
        items: execution.items ?? current.items,
      }));
      setSelectedExec(execution);
    } else {
      setRun((current) => ({
        ...current,
        name: refreshed.name,
        description: refreshed.description,
      }));
    }
    setNameVal(refreshed.name);
    setHistoryRefresh((value) => value + 1);
  };

  const handleDispatchGithub = async () => {
    if (dispatchLock.current) return;
    dispatchLock.current = true;
    setActionError(null);
    setDispatchingGithub(true);
    try {
      // The dispatch opens a new execution — previous builds stay in history.
      const res = await testRunsApi.dispatchGithub(run.id);
      applyNewCurrentRun(res.data);
      setToastMessage(`Dispatched Execution #${res.data.currentExecution?.executionIndex ?? ''} to GitHub — previous results are kept in the build history.`);
      setTimeout(() => setToastMessage(null), 3000);
    } catch (e: any) {
      showActionError(e.message || 'Failed to dispatch GitHub workflow');
      await pollAutomatedRun();
    } finally {
      dispatchLock.current = false;
      setDispatchingGithub(false);
    }
  };

  const handleStopGithub = async () => {
    if (stopLock.current) return;
    stopLock.current = true;
    setActionError(null);
    setStoppingGithub(true);
    try {
      const res = await testRunsApi.stopGithub(run.id);
      if (isCurrentSelected) {
        setRun(res.data);
        setSelectedExec(res.data.currentExecution ?? null);
      } else {
        setRun(res.data);
      }
      setToastMessage('Stop requested. This build stays reserved until GitHub confirms it has stopped.');
      setTimeout(() => setToastMessage(null), 3000);
    } catch (e: any) {
      stopLock.current = false;
      setStoppingGithub(false);
      showActionError(e.message || 'Failed to stop the GitHub build');
    }
  };

  const handleRerunGithubConfirm = async () => {
    if (rerunLock.current) return;
    rerunLock.current = true;
    setActionError(null);
    setRerunningGithub(true);
    const ingestBaseline = selectedExec?.lastAcceptedGithubRunAttempt ?? 0;
    try {
      // Re-dispatches the selected build in place — no new execution.
      const res = await testRunsApi.rerunGithub(run.id, selectedExec?.id);
      setRun(res.data);
      const exec = res.data.currentExecution ?? null;
      if (exec && !['pending', 'running', 'ingesting'].includes(exec.status)) {
        setSelectedExec({ ...exec, status: 'running', finishedAt: null });
      } else {
        setSelectedExec(exec);
      }
      setGithubRerunWatchBaseline(ingestBaseline);
      setWatchingGithubRerun(true);
      setHistoryRefresh((n) => n + 1);
      void pollAutomatedRun();
      setToastMessage(`Re-running Execution #${res.data.currentExecution?.executionIndex ?? ''} on GitHub — only failed scenarios will be updated.`);
      setTimeout(() => setToastMessage(null), 3000);
      setGithubRerunConfirmOpen(false);
    } catch (e: any) {
      showActionError(e.message || 'Failed to re-run GitHub workflow');
      await pollAutomatedRun();
    } finally {
      rerunLock.current = false;
      setRerunningGithub(false);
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
      let updatedItems = r.items.map((item) => (item.id === itemId ? { ...item, ...payload.itemPatch } : item));
      const patched = updatedItems.find((item) => item.id === itemId);
      if (patched?.parentOutlineId != null) {
        const parentId = patched.parentOutlineId;
        const siblings = updatedItems.filter((item) => item.parentOutlineId === parentId);
        const parentIndex = updatedItems.findIndex((item) => item.id === parentId);
        if (parentIndex >= 0) {
          updatedItems = updatedItems.map((item, index) => index === parentIndex
            ? { ...item, executionStatus: deriveOutlineParentStatus(siblings) as ExecutionStatus }
            : item);
        }
      }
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
  // The empty build a run is born with. The backend dispatches into it rather
  // than opening a second one, so there is nothing to re-run yet — mirror that
  // here instead of offering a button that would re-run a build that never ran.
  const selectedNeverTriggered =
    !!selectedExec &&
    (selectedExec.status === 'created' || selectedExec.status === 'not_started') &&
    !selectedExec.startedAt &&
    !selectedExec.githubRunId;
  const isBuildInFlight = capabilities.canTriggerBuild && isAutomatedRunInFlight(effectiveStatus, isCurrentSelected);
  const buildIsStale = isCurrentSelected
    && settingsVersion != null
    && selectedExec?.configurationVersion != null
    && selectedExec.configurationVersion < settingsVersion;
  const anotherBuildActive = !isCurrentSelected && isActiveGithubBuildStatus(run.status);
  const activeBuild = isCurrentSelected ? selectedExec : run.currentExecution;
  const canStopBuild = !!activeBuild?.githubRunId && isActiveGithubBuildStatus(activeBuild.status);
  const effectiveStatusOption = RUN_STATUS_OPTIONS.find((opt) => opt.value === effectiveStatus);

  // Assignees actually present on this run — filtering by a project member who
  // owns nothing here would only ever return an empty list.
  const runExecutableItems = selectExecutableItems(run.items);
  const assigneesInRun = Array.from(
    new Set(runExecutableItems.map((i) => i.assignedTo).filter((a): a is string => !!a && a.trim() !== '')),
  ).sort((a, b) => a.localeCompare(b));

  const search = searchFilter.trim().toLowerCase();
  const filtersActive = statusFilter.size > 0 || search !== '' || assigneeFilter !== '' || typeFilter !== 'all';
  const filterState = {
    statusFilter,
    search,
    assigneeFilter,
    unassignedSentinel: UNASSIGNED_FILTER,
  };

  const filteredEntries = useMemo((): DisplayEntry[] => {
    const entries = buildDisplayEntries(run.items);
    const detailFiltersActive = statusFilter.size > 0 || search !== '' || assigneeFilter !== '';
    const result: DisplayEntry[] = [];
    for (const entry of entries) {
      if (typeFilter === 'scenarios' && entry.kind === 'outline') continue;
      if (typeFilter === 'outlines' && entry.kind === 'plain') continue;
      if (!detailFiltersActive) {
        result.push(entry);
        continue;
      }
      if (entry.kind === 'plain') {
        if (itemMatchesFilters(entry.item, filterState)) result.push(entry);
        continue;
      }
      const matchingChildren = entry.children.filter((child) => itemMatchesFilters(child, filterState));
      if (matchingChildren.length > 0) {
        result.push({ kind: 'outline', parent: entry.parent, children: matchingChildren });
      }
    }
    return result;
  }, [run.items, statusFilter, search, assigneeFilter, typeFilter]);

  const filteredExecutableCount = useMemo(
    () => filteredEntries.reduce((count, entry) => count + (entry.kind === 'plain' ? 1 : entry.children.length), 0),
    [filteredEntries],
  );

  const byFolder = filteredEntries.reduce(
    (acc, entry) => {
      const anchor = entry.kind === 'plain' ? entry.item : entry.parent;
      const folderName = anchor.testCase?.folder?.name ?? 'Uncategorized';
      const key = String(anchor.snapshotFolderId ?? anchor.testCase?.folderId ?? 0);
      if (!acc[key]) acc[key] = { name: folderName, entries: [] as DisplayEntry[] };
      acc[key].entries.push(entry);
      return acc;
    },
    {} as Record<string, { name: string; entries: DisplayEntry[] }>,
  );

  // Count each outline row as its own scenario for the result filters.
  const { counts } = summarizeItemsExpanded(runExecutableItems);
  const integrationProvider = getTestRunIntegrationProvider(run);
  const showSettingsTab = run.executionMode === 'automated';
  const resultsBasePath = `/projects/${run.projectId}/test-runs/${run.id}`;
  const isSettingsRoute = pathname === `${resultsBasePath}/settings` || pathname.startsWith(`${resultsBasePath}/settings/`) || pathname === `${resultsBasePath}/schedule`;
  const isResultsRoute = pathname === resultsBasePath;

  useEffect(() => {
    if (isSettingsRoute && !showSettingsTab) {
      router.replace(resultsBasePath);
    }
  }, [isSettingsRoute, showSettingsTab, resultsBasePath, router]);

  if (isSettingsRoute && !showSettingsTab) {
    return null;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
            <div className="flex min-w-0 max-w-full items-center gap-2">
              {isResultsRoute && run.executionMode === 'automated' && (
                <TestRunMeasurement key={`${run.projectId}:${run.id}`} projectId={run.projectId} runId={run.id} />
              )}
              {editingName && run.executionMode === 'manual' ? (
                <input autoFocus value={nameVal} onChange={(e) => setNameVal(e.target.value)}
                  onBlur={handleNameBlur}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleNameBlur(); if (e.key === 'Escape') { setNameVal(run.name); setEditingName(false); } }}
                  className="text-2xl font-semibold bg-transparent border-b-2 border-[var(--ring)] outline-none text-[var(--foreground)] flex-1" />
              ) : (
                <h1
                  className={`min-w-0 break-words text-2xl font-semibold text-[var(--foreground)] ${run.executionMode === 'manual' ? 'cursor-pointer hover:opacity-80' : ''}`}
                  onClick={run.executionMode === 'manual' ? () => setEditingName(true) : undefined}
                  title={run.executionMode === 'manual' ? 'Click to edit' : undefined}
                >
                  {run.name}
                </h1>
              )}
            </div>
            {run.executionMode === 'manual' && selectedExec && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border border-[var(--border-medium)] px-2.5 py-0.5 text-xs font-medium ${
                  isCurrentSelected ? 'bg-[var(--surface-400)] text-[var(--muted-foreground)]' : 'bg-[var(--accent)]/10 text-[var(--accent)]'
                }`}
                data-testid="execution-badge"
              >
                Execution #{selectedExec.executionIndex}
                {!isCurrentSelected && ' (history)'}
              </span>
            )}
            {run.executionMode === 'manual' && (isCurrentSelected ? (
              <StatusDropdown
                value={run.status}
                options={statusOptions}
                onChange={handleStatusChange}
                disabled={!capabilities.canUpdateRunStatus}
                disabledTitle={LOCKED_RESULT_HINT}
                testId="run-status"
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
            ))}
          </div>

        </div>

        {run.description && <p className="text-sm text-[var(--muted-foreground)]">{run.description}</p>}

        <TestRunPageTabs projectId={run.projectId} runId={run.id} showSettings={showSettingsTab} />

        {(isResultsRoute || isSettingsRoute) && run.executionMode === 'automated' && (
          <section aria-label="Build controls" className={`flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--border-medium)] bg-[var(--canvas-soft)] p-4 lg:flex-row lg:items-center ${isSettingsRoute ? 'lg:justify-end' : 'lg:justify-between'}`}>
            {isSettingsRoute && (
              <Link
                href={resultsBasePath}
                data-testid="settings-results-link"
                className="text-xs text-[var(--primary)] underline-offset-4 hover:underline"
              >
                {selectedExec?.githubWorkflowUrl ? 'Open the workflow link on results' : 'Workflow link appears on the results view'}
              </Link>
            )}
            {!isSettingsRoute && <div data-testid="build-status-row" className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
              <span data-testid="execution-badge" className="text-sm font-semibold text-[var(--foreground)]">
                {selectedExec ? `Build #${selectedExec.executionIndex}${isCurrentSelected ? '' : ' (history)'}` : 'Build'}
              </span>
              <AutomatedBuildStatus
                execution={selectedExec}
                effectiveStatus={effectiveStatus}
                inFlight={isBuildInFlight}
                fallbackLabel={effectiveStatusOption?.label ?? effectiveStatus}
                reportHref={executionHasAllureSource(selectedExec) ? `/projects/${run.projectId}/test-runs/${run.id}/reports?build=${selectedExec!.executionIndex}` : null}
                onRecoverWorkflowLink={() => { void recoverWorkflowLink(); }}
              />
              {runExecutableItems.length > 0 && (
                <span className="basis-full text-xs text-[var(--muted-foreground)] xl:basis-auto" data-testid="build-result-summary">
                  {runExecutableItems.length - (counts.not_executed ?? 0)}/{runExecutableItems.length} executed
                  {' · '}{counts.passed ?? 0} passed
                  {' · '}{(counts.failed ?? 0) + (counts.error ?? 0)} failed
                  {' · '}{counts.skipped ?? 0} skipped
                  {' · '}{counts.not_executed ?? 0} not executed
                </span>
              )}
            </div>}
            {!isSettingsRoute && buildIsStale && (
              <span className="text-xs text-[var(--muted-foreground)]" data-testid="stale-build-indicator">
                Settings changed since this build. Trigger GitHub Build to use them.
              </span>
            )}
            {capabilities.canTriggerBuild && integrationProvider && (
              <AutomatedRunActions
                effectiveStatus={effectiveStatus}
                selectedExecution={selectedExec}
                selectedNeverTriggered={selectedNeverTriggered}
                dispatchingGithub={dispatchingGithub}
                rerunningGithub={rerunningGithub}
                onDispatchGithub={handleDispatchGithub}
                onConfirmGithubRerun={() => setGithubRerunConfirmOpen(true)}
                onStopGithub={handleStopGithub}
                stoppingGithub={stoppingGithub}
                canStopBuild={canStopBuild}
                showRerun={!isSettingsRoute}
                isCurrentSelected={isCurrentSelected}
                buildSlotBusy={anotherBuildActive}
                failedCount={selectExecutableItems(run.items).filter((item) => ['failed', 'error'].includes(item.executionStatus)).length}
              />
            )}
          </section>
        )}

        {actionError && (
          <div className="flex items-start gap-2 rounded-md border border-[var(--destructive)]/40 bg-[var(--destructive)]/10 px-3 py-2">
            <TestRunGherkinErrorMessage projectId={run.projectId} runId={run.id} announce={false} message={actionError} className="min-w-0 flex-1 break-words text-sm text-[var(--destructive)]" />
            <button type="button" aria-label="Dismiss error" className="shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" onClick={() => setActionError(null)}>×</button>
          </div>
        )}

        {isResultsRoute && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="xs"
                variant="secondary"
                className="border-[var(--border-medium)]"
                disabled={syncingSnapshots}
                onClick={() => handleSyncSnapshots('all')}
              >
                {syncingSnapshots ? 'Syncing...' : 'Sync All'}
              </Button>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                className="border-[var(--border-medium)]"
                disabled={syncingSnapshots}
                onClick={() => handleSyncSnapshots('not_executed_only')}
              >
                Sync Not Executed Only
              </Button>
              {canWriteRuns && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => { void openAddModal(); }}
                  data-testid="add-test-cases-btn"
                >
                  + Add test cases
                </Button>
              )}
              {capabilities.canStartExecution && (
                <ManualRunActions
                  starting={startingExecution}
                  onStart={() => setStartExecConfirmOpen(true)}
                />
              )}
            </div>
          </>
        )}
      </div>

      {isSettingsRoute && showSettingsTab && (
        <>
          <AutomationConfigurationPanel
            run={run}
            selectedExecution={selectedExec}
            onSaved={handleAutomationConfigurationSaved}
            onSuccess={(message) => {
              setToastMessage(message);
              setTimeout(() => setToastMessage(null), 3000);
            }}
          />
          {capabilities.canTriggerBuild && integrationProvider && (
            <GithubDispatchSchedulePanel
              testRunId={run.id}
              alwaysExpanded
              onTriggerComplete={(execution) => void handleScheduleTriggerComplete(execution)}
            />
          )}
        </>
      )}

      {isResultsRoute && (
        <ExecutionHistoryPanel
          runId={run.id}
          currentExecutionId={run.currentExecutionId ?? null}
          selectedExecutionId={selectedExec?.id ?? null}
          refreshToken={historyRefresh}
          onSelect={handleSelectExecution}
          hideSelectedSummary={run.executionMode === 'automated'}
        />
      )}

      {isResultsRoute && (
      <>
      <IngestDiagnostics key={selectedExec?.id ?? 'current'} diagnostics={selectedExec?.ingestDiagnostics} projectId={run.projectId} testRunId={run.id} items={run.items} />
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
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | 'scenarios' | 'outlines')}
            aria-label="Filter by scenario type"
            data-testid="result-type-filter"
            className="rounded-[var(--rounded-md)] border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs text-[var(--foreground)] outline-none focus:border-[var(--ring)]"
          >
            <option value="all">All types</option>
            <option value="scenarios">Scenarios</option>
            <option value="outlines">Outlines</option>
          </select>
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
                {filteredExecutableCount} of {runExecutableItems.length} test cases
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
              className={`inline-flex items-center rounded-full border border-[var(--border-medium)] px-2 py-0.5 text-xs font-medium transition-shadow ${opt.color} ${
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

      {filtersActive && filteredExecutableCount === 0 && (
        <p className="text-sm text-[var(--muted-foreground)]" data-testid="no-filter-matches">
          No test cases match the current filters.
        </p>
      )}

      {/* Items grouped by folder */}
      {Object.entries(byFolder).map(([folderId, group]) => (
        <div key={folderId} className="space-y-2">
          <h2 className="text-[var(--caption)] font-semibold text-[var(--ink)]">{group.name}</h2>
          <div className="space-y-1.5">
            {group.entries.map((entry) => entry.kind === 'plain' ? (
              <ItemRow
                key={entry.item.id}
                runId={run.id}
                item={entry.item}
                onUpdate={handleItemUpdate}
                onDelete={handleItemDeleteClick}
                hideDelete={run.executionMode === 'automated' || isOutlineParentItem(entry.item)}
                embeddedMap={embeddedMap}
                projectMembers={projectMembers}
                buildQuery={buildQuery}
                resultsLocked={resultsLocked}
              />
            ) : (
              <OutlineGroupRow
                key={entry.parent.id}
                parent={entry.parent}
                children={entry.children}
                runId={run.id}
                onUpdate={handleItemUpdate}
                embeddedMap={embeddedMap}
                projectMembers={projectMembers}
                buildQuery={buildQuery}
                resultsLocked={resultsLocked}
              />
            ))}
          </div>
        </div>
      ))}
      </>
      )}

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
          ? 'Sync all snapshots to the latest test cases and reset execution results. This will remove current execution artifacts and statuses for this run. It does not add or remove test cases; settings changes apply to the next build.'
          : 'Sync snapshots only for items that are currently not executed. Executed results remain unchanged.'}
        confirmLabel={syncModeToConfirm === 'all' ? 'Sync All' : 'Sync Not Executed'}
        onConfirm={handleSyncSnapshotsConfirm}
        onCancel={() => setSyncModeToConfirm(null)}
      />

      <ConfirmDialog
        open={githubRerunConfirmOpen}
        title={`Re-run Build #${selectedExec?.executionIndex ?? ''}`}
        description={`This asks GitHub to re-run failed jobs for the linked workflow run of Build #${selectedExec?.executionIndex ?? ''}. Only failed/error scenarios should execute again. Existing passing results and earlier ingest history are preserved.`}
        confirmLabel="Re-run failed tests"
        loading={rerunningGithub}
        loadingLabel="Re-running..."
        onConfirm={handleRerunGithubConfirm}
        onCancel={() => { if (!rerunningGithub) setGithubRerunConfirmOpen(false); }}
      />

      <ConfirmDialog
        open={startExecConfirmOpen}
        title="Start New Execution"
        description={`Current results are kept as Execution #${selectedExec?.executionIndex ?? ''} in the build history. A new execution starts with the latest test-case content and all results reset.`}
        confirmLabel="Start New Execution"
        onConfirm={handleStartExecutionConfirm}
        onCancel={() => setStartExecConfirmOpen(false)}
      />

      {(toastMessage || toastError) && (
        // Sits above the floating Ask Tessa launcher (bottom-4 + ~40px button) instead of under it.
        <div
          className="pointer-events-none fixed right-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col items-end gap-2"
          style={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom, 0px))' }}
        >
          {toastMessage && (
            <div role="status" className="pointer-events-auto max-h-[40vh] w-full overflow-y-auto break-words rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs text-[var(--foreground)] shadow-lg">
              {toastMessage}
            </div>
          )}
          {toastError && (
            <div className="pointer-events-auto flex max-h-[40vh] w-full items-start gap-2 overflow-y-auto break-words rounded-md border border-[var(--destructive)]/40 bg-[var(--card)] px-3 py-2 text-xs shadow-lg">
              <TestRunGherkinErrorMessage projectId={run.projectId} runId={run.id} message={toastError} className="min-w-0 flex-1 text-xs text-[var(--destructive)]" />
              <button type="button" aria-label="Dismiss notification" className="shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" onClick={() => setToastError(null)}>×</button>
            </div>
          )}
        </div>
      )}

      {canWriteRuns && (run.executionMode === 'manual' || addConfiguration) && (
        <AddTestCasesModal
          open={addModalOpen}
          onClose={() => setAddModalOpen(false)}
          run={run}
          onAdd={handleAddItems}
          automation={run.executionMode === 'automated' && addConfiguration ? { configuration: addConfiguration } : undefined}
        />
      )}
    </div>
  );
}
