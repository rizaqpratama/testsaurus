'use client';

import { useMemo, useState } from 'react';
import { ListChecks, Plus, Trash2 } from 'lucide-react';
import type {
  ExecutionLayout,
  ExecutionLayoutJob,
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
  countLayoutAssignmentSlots,
  groupLayoutValidationIssues,
  readPlanAutomationMode,
  summarizeLayoutAssignments,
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
import ExecutionLayoutAssignmentDialog from '@/components/test-runs/ExecutionLayoutAssignmentDialog';
import ExecutionLayoutSummary from '@/components/test-runs/ExecutionLayoutSummary';

const ENV_INPUT_CLASS =
  'h-9 w-full min-w-0 rounded-[var(--rounded-sm)] border border-[var(--hairline)] bg-[var(--surface-card)] px-2.5 py-1 font-mono text-[var(--code-size)] text-[var(--ink)] outline-none transition-colors focus-visible:border-[var(--hairline-strong)] focus-visible:ring-2 focus-visible:ring-[var(--hairline)]/70';

interface Props {
  projectId: number;
  layout: ExecutionLayout;
  onChange: (layout: ExecutionLayout) => void;
  testCases: TestCase[];
  selectedTestCaseIds: number[];
  outlineSelections: Record<number, number[]>;
  /** When false, the step/page wrapper owns the section title. */
  showIntro?: boolean;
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

function outlineRowCountByCase(
  testCases: TestCase[],
  selectedTestCaseIds: number[],
): Record<number, number> {
  const selected = new Set(selectedTestCaseIds);
  const map: Record<number, number> = {};
  for (const testCase of testCases) {
    if (!selected.has(testCase.id)) continue;
    const rows = compileScenarioOutline(testCase.content ?? '');
    if (rows?.length) map[testCase.id] = rows.length;
  }
  return map;
}

export default function ExecutionLayoutEditor({
  projectId,
  layout,
  onChange,
  testCases,
  selectedTestCaseIds,
  outlineSelections,
  showIntro = true,
}: Props) {
  const [assignmentDialogOpen, setAssignmentDialogOpen] = useState(false);
  const [assignmentJobIndex, setAssignmentJobIndex] = useState(0);

  const outlineCounts = useMemo(
    () => outlineRowCountByCase(testCases, selectedTestCaseIds),
    [testCases, selectedTestCaseIds],
  );

  const outlineSelectionList = useMemo(
    () => Object.entries(outlineSelections).map(([testCaseId, rowIndexes]) => ({
      testCaseId: Number(testCaseId),
      rowIndexes,
    })),
    [outlineSelections],
  );

  const assignmentSummary = useMemo(() => summarizeLayoutAssignments({
    layout,
    testCaseIds: selectedTestCaseIds,
    outlineSelections: outlineSelectionList,
    outlineRowCountByCase: outlineCounts,
  }), [layout, outlineCounts, outlineSelectionList, selectedTestCaseIds]);

  const validationIssues = useMemo(() => {
    if (!selectedTestCaseIds.length) return [];
    return validateExecutionLayoutAgainstSelection({
      layout,
      testCaseIds: selectedTestCaseIds,
      outlineSelections: outlineSelectionList,
      outlineRowCountByCase: outlineCounts,
    });
  }, [layout, outlineCounts, outlineSelectionList, selectedTestCaseIds]);

  const groupedValidationIssues = useMemo(
    () => groupLayoutValidationIssues(validationIssues),
    [validationIssues],
  );

  const mode = readPlanAutomationMode(layout.planEnv);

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
    updateLayout({
      ...layout,
      planEnv: applyAutomationModeToPlanEnv(layout.planEnv, nextMode, { projectId: String(projectId) })
        .concat([{ key: JOB_PLAN_TESTSAURUS_PLAN_KEY, value: '1' }]),
      jobs: layout.jobs.map((job) => ({
        ...job,
        env: applyAutomationModeToJobEnv(job.env, nextMode),
      })),
    });
  };

  const updateJob = (index: number, job: ExecutionLayoutJob) => {
    const jobs = [...layout.jobs];
    jobs[index] = job;
    updateLayout({ ...layout, jobs });
  };

  const addJob = () => {
    updateLayout({
      ...layout,
      jobs: [
        ...layout.jobs,
        {
          name: `Job ${layout.jobs.length + 1}`,
          phase: 'P2',
          env: applyAutomationModeToJobEnv([], mode),
          assignments: [],
        },
      ],
    });
  };

  const removeJob = (index: number) => {
    if (layout.jobs.length <= 1) return;
    updateLayout({ ...layout, jobs: layout.jobs.filter((_, jobIndex) => jobIndex !== index) });
  };

  const openAssignmentDialog = (jobIndex?: number) => {
    setAssignmentJobIndex(jobIndex ?? 0);
    setAssignmentDialogOpen(true);
  };

  const jobAssignmentCount = (job: ExecutionLayoutJob) => countLayoutAssignmentSlots(
    job.assignments,
    outlineCounts,
    outlineSelectionList,
  );

  const jobMissingRequiredEnv = (job: ExecutionLayoutJob) =>
    JOB_PLAN_REQUIRED_JOB_ENV_KEYS.some((key) => !job.env.find((entry) => entry.key === key)?.value.trim());

  return (
    <>
      <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
        {showIntro && (
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold text-[var(--ink)]">Phase &amp; job group designer</h3>
            <p className="text-xs text-[var(--muted-foreground)]">
              Assign selected test cases to phased jobs for GitHub dispatch.
            </p>
          </div>
        )}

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

        <ExecutionLayoutSummary summary={assignmentSummary} />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-[var(--ink)]">Jobs</span>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => openAssignmentDialog()}
              data-testid="execution-layout-manage-assignments"
            >
              <ListChecks data-icon="inline-start" />
              Manage assignments
            </Button>
            <Button type="button" variant="outline" size="xs" onClick={addJob}>
              <Plus data-icon="inline-start" />
              Add job
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          {layout.jobs.map((job, jobIndex) => {
            const assignedCount = jobAssignmentCount(job);
            const missingEnv = jobMissingRequiredEnv(job);
            return (
              <article
                key={`${job.name}-${jobIndex}`}
                className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3"
                data-testid={`execution-layout-job-${jobIndex}`}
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

                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[var(--muted-foreground)]" data-testid={`execution-layout-job-count-${jobIndex}`}>
                    <span className="font-semibold text-[var(--ink)]">{assignedCount}</span>
                    {' '}scenario{assignedCount === 1 ? '' : 's'} assigned
                    {missingEnv ? (
                      <span className="text-[var(--destructive)]"> · missing required env</span>
                    ) : null}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => openAssignmentDialog(jobIndex)}
                    data-testid={`execution-layout-manage-job-${jobIndex}`}
                  >
                    Manage
                  </Button>
                </div>

                <div className="grid gap-2">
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
              </article>
            );
          })}
        </div>

        {groupedValidationIssues.length > 0 && (
          <div
            className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-xs text-[var(--destructive)]"
            data-testid="execution-layout-validation"
          >
            {groupedValidationIssues.map((issue) => (
              <div key={`${issue.kind}-${issue.message}`} className="flex flex-col gap-1">
                <p>{issue.message}</p>
                {issue.examples?.map((example) => (
                  <p key={example} className="text-[var(--destructive)]/80">{example}</p>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      <ExecutionLayoutAssignmentDialog
        open={assignmentDialogOpen}
        onOpenChange={setAssignmentDialogOpen}
        projectId={projectId}
        layout={layout}
        onChange={updateLayout}
        testCases={testCases}
        selectedTestCaseIds={selectedTestCaseIds}
        outlineSelections={outlineSelections}
        outlineRowCountByCase={outlineCounts}
        initialJobIndex={assignmentJobIndex}
      />
    </>
  );
}
