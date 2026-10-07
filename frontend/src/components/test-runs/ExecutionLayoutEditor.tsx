'use client';

import { useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type {
  ExecutionLayout,
  ExecutionLayoutJob,
  JobAssignment,
  JobPlanAutomationMode,
  JobPlanEnvEntry,
  TestCase,
} from '@/types';
import {
  JOB_PLAN_AUTOMATION_MODES,
  JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS,
  JOB_PLAN_PHASES,
  JOB_PLAN_REQUIRED_JOB_ENV_KEYS,
  JOB_PLAN_TESTSAURUS_PLAN_KEY,
  applyAutomationModeToJobEnv,
  applyAutomationModeToPlanEnv,
  buildDefaultExecutionLayout,
  readPlanAutomationMode,
  validateExecutionLayoutAgainstSelection,
} from '@/types';
import { compileScenarioOutline } from '@/lib/gherkin';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';

const ENV_INPUT_CLASS =
  'h-9 w-full min-w-0 rounded-[var(--rounded-sm)] border border-[var(--hairline)] bg-[var(--surface-card)] px-2.5 py-1 font-mono text-[var(--code-size)] text-[var(--ink)] outline-none transition-colors focus-visible:border-[var(--hairline-strong)] focus-visible:ring-2 focus-visible:ring-[var(--hairline)]/70';

interface Props {
  projectId: number;
  layout: ExecutionLayout | null;
  onChange: (layout: ExecutionLayout | null) => void;
  testCases: TestCase[];
  selectedTestCaseIds: number[];
  outlineSelections: Record<number, number[]>;
  useLayout: boolean;
  onUseLayoutChange: (enabled: boolean) => void;
  /** When false, the step/page wrapper owns the section title. */
  showIntro?: boolean;
}

function readEnv(entries: JobPlanEnvEntry[], key: string) {
  return entries.find((entry) => entry.key === key)?.value ?? '';
}

function writeEnv(entries: JobPlanEnvEntry[], key: string, value: string) {
  const index = entries.findIndex((entry) => entry.key === key);
  if (index >= 0) {
    const next = [...entries];
    next[index] = { key, value };
    return next;
  }
  return [...entries, { key, value }];
}

function visiblePlanEnv(entries: JobPlanEnvEntry[]) {
  const hidden = new Set(['NV_QA_PROJECT_ID', 'NV_QA_AUTOMATION_MODE', JOB_PLAN_TESTSAURUS_PLAN_KEY]);
  return entries.filter((entry) => !hidden.has(entry.key));
}

function selectedCases(
  testCases: TestCase[],
  selectedTestCaseIds: number[],
): TestCase[] {
  const selected = new Set(selectedTestCaseIds);
  return testCases.filter((testCase) => selected.has(testCase.id));
}

function outlineRowCountByCase(
  testCases: TestCase[],
  selectedTestCaseIds: number[],
): Record<number, number> {
  const map: Record<number, number> = {};
  for (const testCase of selectedCases(testCases, selectedTestCaseIds)) {
    const rows = compileScenarioOutline(testCase.content ?? '');
    if (rows?.length) map[testCase.id] = rows.length;
  }
  return map;
}

function assignmentForCase(job: ExecutionLayoutJob, testCaseId: number): JobAssignment | undefined {
  return job.assignments.find((assignment) => assignment.testCaseId === testCaseId);
}

function toggleCaseAssignment(job: ExecutionLayoutJob, testCaseId: number, assigned: boolean): JobAssignment[] {
  const without = job.assignments.filter((assignment) => assignment.testCaseId !== testCaseId);
  if (!assigned) return without;
  return [...without, { testCaseId }];
}

function toggleOutlineRow(
  job: ExecutionLayoutJob,
  testCaseId: number,
  rowIndex: number,
  selected: boolean,
  allowedRows: number[],
): JobAssignment[] {
  const existing = assignmentForCase(job, testCaseId);
  const current = existing?.rowIndexes?.length
    ? existing.rowIndexes
    : allowedRows;
  const nextRows = selected
    ? [...new Set([...current, rowIndex])]
    : current.filter((index) => index !== rowIndex);
  const without = job.assignments.filter((assignment) => assignment.testCaseId !== testCaseId);
  if (!nextRows.length) return without;
  if (nextRows.length === allowedRows.length) {
    return [...without, { testCaseId }];
  }
  return [...without, { testCaseId, rowIndexes: nextRows }];
}

export default function ExecutionLayoutEditor({
  projectId,
  layout,
  onChange,
  testCases,
  selectedTestCaseIds,
  outlineSelections,
  useLayout,
  onUseLayoutChange,
  showIntro = true,
}: Props) {
  const outlineCounts = useMemo(
    () => outlineRowCountByCase(testCases, selectedTestCaseIds),
    [testCases, selectedTestCaseIds],
  );

  const validationIssues = useMemo(() => {
    if (!layout || !useLayout || !selectedTestCaseIds.length) return [];
    return validateExecutionLayoutAgainstSelection({
      layout,
      testCaseIds: selectedTestCaseIds,
      outlineSelections: Object.entries(outlineSelections).map(([testCaseId, rowIndexes]) => ({
        testCaseId: Number(testCaseId),
        rowIndexes,
      })),
      outlineRowCountByCase: outlineCounts,
    });
  }, [layout, useLayout, selectedTestCaseIds, outlineSelections, outlineCounts]);

  const mode = layout ? readPlanAutomationMode(layout.planEnv) : 'api';

  const ensureLayout = (): ExecutionLayout =>
    layout ?? buildDefaultExecutionLayout(String(projectId), 'api', 'run-plan');

  const updateLayout = (next: ExecutionLayout) => {
    onChange({
      ...next,
      planEnv: applyAutomationModeToPlanEnv(next.planEnv, readPlanAutomationMode(next.planEnv), {
        projectId: String(projectId),
      }).concat(
        next.planEnv.some((entry) => entry.key === JOB_PLAN_TESTSAURUS_PLAN_KEY)
          ? []
          : [{ key: JOB_PLAN_TESTSAURUS_PLAN_KEY, value: '1' }],
      ),
    });
  };

  const setMode = (nextMode: JobPlanAutomationMode) => {
    const base = ensureLayout();
    updateLayout({
      ...base,
      planEnv: applyAutomationModeToPlanEnv(base.planEnv, nextMode, { projectId: String(projectId) })
        .concat([{ key: JOB_PLAN_TESTSAURUS_PLAN_KEY, value: '1' }]),
      jobs: base.jobs.map((job) => ({
        ...job,
        env: applyAutomationModeToJobEnv(job.env, nextMode),
      })),
    });
  };

  const updateJob = (index: number, job: ExecutionLayoutJob) => {
    const base = ensureLayout();
    const jobs = [...base.jobs];
    jobs[index] = job;
    updateLayout({ ...base, jobs });
  };

  const addJob = () => {
    const base = ensureLayout();
    updateLayout({
      ...base,
      jobs: [
        ...base.jobs,
        {
          name: `Job ${base.jobs.length + 1}`,
          phase: 'P2',
          env: applyAutomationModeToJobEnv([], mode),
          assignments: [],
        },
      ],
    });
  };

  const removeJob = (index: number) => {
    const base = ensureLayout();
    if (base.jobs.length <= 1) return;
    updateLayout({ ...base, jobs: base.jobs.filter((_, jobIndex) => jobIndex !== index) });
  };

  return (
    <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {showIntro ? (
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold text-[var(--ink)]">Phase &amp; job group designer</h3>
            <p className="text-xs text-[var(--muted-foreground)]">
              Assign selected test cases to phased jobs for GitHub dispatch. Leave off to use the repo job_configs file.
            </p>
          </div>
        ) : (
          <p className="text-xs text-[var(--muted-foreground)]">
            Turn on to design run phases and CI job groups for this build.
          </p>
        )}
        <label className="flex items-center gap-2 text-sm text-[var(--foreground)]">
          <input
            type="checkbox"
            checked={useLayout}
            data-testid="execution-layout-toggle"
            onChange={(event) => {
              const enabled = event.target.checked;
              onUseLayoutChange(enabled);
              if (enabled && !layout) {
                onChange(buildDefaultExecutionLayout(String(projectId), 'api', 'run-plan'));
              }
              if (!enabled) onChange(null);
            }}
          />
          Design phases &amp; job groups on this run
        </label>
      </div>

      {useLayout && layout && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-sm font-semibold text-[var(--ink)]">Plan key</span>
              <Input
                value={layout.planKey}
                onChange={(event) => updateLayout({ ...layout, planKey: event.target.value })}
                placeholder="regression-api"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-semibold text-[var(--ink)]">Automation mode</span>
              <Select value={mode} onValueChange={(value) => setMode(value as JobPlanAutomationMode)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {JOB_PLAN_AUTOMATION_MODES.map((candidate) => (
                    <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-[var(--ink)]">Plan environment</span>
            <div className="grid gap-2">
              {visiblePlanEnv(layout.planEnv).map((entry) => (
                <div key={entry.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2">
                  <span className="self-center font-mono text-xs text-[var(--muted-foreground)]">{entry.key}</span>
                  <Input
                    className={ENV_INPUT_CLASS}
                    value={entry.value}
                    onChange={(event) => updateLayout({
                      ...layout,
                      planEnv: writeEnv(layout.planEnv, entry.key, event.target.value),
                    })}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[var(--ink)]">Jobs</span>
            <Button type="button" variant="outline" size="xs" onClick={addJob}>
              <Plus data-icon="inline-start" />
              Add job
            </Button>
          </div>

          <div className="flex flex-col gap-4">
            {layout.jobs.map((job, jobIndex) => (
              <article
                key={`${job.name}-${jobIndex}`}
                className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3"
              >
                <div className="mb-3 grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
                  <Input
                    value={job.name}
                    onChange={(event) => updateJob(jobIndex, { ...job, name: event.target.value })}
                    placeholder="Job name"
                  />
                  <Select
                    value={job.phase}
                    onValueChange={(value) => updateJob(jobIndex, { ...job, phase: value })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {JOB_PLAN_PHASES.map((phase) => (
                        <SelectItem key={phase} value={phase}>{phase}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={layout.jobs.length <= 1}
                    onClick={() => removeJob(jobIndex)}
                    aria-label={`Remove ${job.name}`}
                  >
                    <Trash2 className="size-4 text-[var(--destructive)]" />
                  </Button>
                </div>

                <div className="mb-3 grid gap-2">
                  {job.env
                    .filter((entry) => !JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS.includes(entry.key as typeof JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS[number])
                      || mode === 'mobile')
                    .map((entry) => (
                      <div key={`${job.name}-${entry.key}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2">
                        <span className="self-center font-mono text-xs text-[var(--muted-foreground)]">
                          {entry.key}
                          {JOB_PLAN_REQUIRED_JOB_ENV_KEYS.includes(entry.key as typeof JOB_PLAN_REQUIRED_JOB_ENV_KEYS[number]) ? ' *' : ''}
                        </span>
                        <Input
                          className={ENV_INPUT_CLASS}
                          value={entry.value}
                          onChange={(event) => updateJob(jobIndex, {
                            ...job,
                            env: writeEnv(job.env, entry.key, event.target.value),
                          })}
                        />
                      </div>
                    ))}
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                    Assigned cases
                  </span>
                  {selectedCases(testCases, selectedTestCaseIds).map((testCase) => {
                    const assignment = assignmentForCase(job, testCase.id);
                    const rowCount = outlineCounts[testCase.id] ?? 0;
                    const allowedRows = outlineSelections[testCase.id]
                      ?? (rowCount > 0 ? [...Array(rowCount).keys()] : []);
                    return (
                      <div key={`${job.name}-${testCase.id}`} className="rounded-[var(--rounded-sm)] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2">
                        <label className="flex items-center gap-2 text-sm text-[var(--foreground)]">
                          <input
                            type="checkbox"
                            checked={Boolean(assignment)}
                            onChange={(event) => updateJob(jobIndex, {
                              ...job,
                              assignments: toggleCaseAssignment(job, testCase.id, event.target.checked),
                            })}
                          />
                          <span>{testCase.refId ?? `#${testCase.id}`} — {testCase.title}</span>
                        </label>
                        {assignment && rowCount > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2 pl-6">
                            {allowedRows.map((rowIndex) => {
                              const selectedRows = assignment.rowIndexes?.length
                                ? assignment.rowIndexes
                                : allowedRows;
                              const checked = selectedRows.includes(rowIndex);
                              return (
                                <label key={rowIndex} className="flex items-center gap-1 text-xs text-[var(--muted-foreground)]">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(event) => updateJob(jobIndex, {
                                      ...job,
                                      assignments: toggleOutlineRow(
                                        job,
                                        testCase.id,
                                        rowIndex,
                                        event.target.checked,
                                        allowedRows,
                                      ),
                                    })}
                                  />
                                  Row {rowIndex + 1}
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>

          {validationIssues.length > 0 && (
            <div className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-xs text-[var(--destructive)]">
              {validationIssues.map((issue) => (
                <p key={`${issue.kind}-${issue.message}`}>{issue.message}</p>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
