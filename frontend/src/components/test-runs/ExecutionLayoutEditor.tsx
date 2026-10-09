'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ListChecks, Plus, Trash2 } from 'lucide-react';
import type {
  ExecutionLayout,
  ExecutionLayoutJob,
  ExecutionLayoutPhase,
  Folder,
  JobPlanAutomationMode,
  JobPlanEnvEntry,
  TestCase,
  TestDataProfileSummary,
} from '@/types';
import { githubApi } from '@/lib/api/github';
import { isStandardJobPhase, orderPhasesForExecution, PHASE_EXECUTION_HELP } from '@/lib/job-plan-phase-order';
import {
  JOB_PLAN_AUTOMATION_MODES,
  JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS,
  JOB_PLAN_REQUIRED_JOB_ENV_KEYS,
  JOB_PLAN_TESTSAURUS_PLAN_KEY,
  applyAutomationModeToJobEnv,
  applyAutomationModeToPlanEnv,
  buildTestDataProfileNameOptions,
  DEFAULT_GITHUB_BRANCH,
  countLayoutAssignmentSlots,
  groupLayoutValidationIssues,
  readPlanAutomationMode,
  normalizeExecutionLayout,
  summarizeLayoutAssignments,
} from '@/types';
import {
  buildOutlineRowCountByCase,
  buildOutlineSelectionList,
  validateLayoutAgainstCaseSelection,
} from '@/lib/execution-layout-selection';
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
  folders: Folder[];
  testCases: TestCase[];
  selectedTestCaseIds: number[];
  outlineSelections: Record<number, number[]>;
  /** When false, the step/page wrapper owns the section title. */
  showIntro?: boolean;
  /** When false, suppress the grouped validation panel until the user attempts to save. */
  showValidation?: boolean;
  /** Called when the user opens assignment or otherwise engages with the layout. */
  onInteract?: () => void;
  githubRepoName?: string | null;
  branch?: string;
}

const TEST_DATA_ENV_KEY = 'NV_QA_TEST_DATA';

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

interface TestDataEnvFieldProps {
  value: string;
  profiles: TestDataProfileSummary[];
  loading: boolean;
  usePicker: boolean;
  manualEntry: boolean;
  repoName: string;
  branchRef: string;
  onChange: (value: string) => void;
  onManualEntryChange: (manual: boolean) => void;
}

function TestDataEnvField({
  value,
  profiles,
  loading,
  usePicker,
  manualEntry,
  repoName,
  branchRef,
  onChange,
  onManualEntryChange,
}: TestDataEnvFieldProps) {
  const profileNames = useMemo(
    () => buildTestDataProfileNameOptions(profiles, value),
    [profiles, value],
  );

  const showPicker = usePicker && !manualEntry;
  const emptyProfileList = !loading && profileNames.length === 0;
  const selectPlaceholder = loading
    ? 'Loading profiles…'
    : emptyProfileList
      ? `No tests/data/*.yml in ${repoName}@${branchRef}`
      : 'Select test data profile…';

  return (
    <div className="flex min-w-0 flex-col gap-1">
      {showPicker ? (
        <Select
          value={value || undefined}
          onValueChange={onChange}
          disabled={loading || emptyProfileList}
        >
          <SelectTrigger className={ENV_INPUT_CLASS} data-testid="execution-layout-test-data-select">
            <SelectValue placeholder={selectPlaceholder} />
          </SelectTrigger>
          <SelectContent>
            {profileNames.map((name) => (
              <SelectItem key={name} value={name}>{name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input
          className={ENV_INPUT_CLASS}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="demo"
          data-testid="execution-layout-test-data-input"
        />
      )}
      {usePicker && (
        <button
          type="button"
          className="self-start text-xs text-[var(--muted-foreground)] underline-offset-2 hover:underline"
          onClick={() => onManualEntryChange(!manualEntry)}
        >
          {manualEntry ? 'Choose from repository' : 'Enter manually'}
        </button>
      )}
    </div>
  );
}

export default function ExecutionLayoutEditor({
  projectId,
  layout,
  onChange,
  folders,
  testCases,
  selectedTestCaseIds,
  outlineSelections,
  showIntro = true,
  showValidation = true,
  onInteract,
  githubRepoName,
  branch,
}: Props) {
  const [assignmentDialogOpen, setAssignmentDialogOpen] = useState(false);
  const [assignmentJobIndex, setAssignmentJobIndex] = useState(0);
  const [testDataProfiles, setTestDataProfiles] = useState<TestDataProfileSummary[]>([]);
  const [testDataProfilesLoading, setTestDataProfilesLoading] = useState(false);
  const [manualTestDataJobs, setManualTestDataJobs] = useState<Set<string>>(() => new Set());

  const trimmedRepoName = githubRepoName?.trim() ?? '';
  const branchRef = branch?.trim() || DEFAULT_GITHUB_BRANCH;
  const canLoadTestDataProfiles = Boolean(trimmedRepoName);

  useEffect(() => {
    if (!canLoadTestDataProfiles) {
      setTestDataProfiles([]);
      setTestDataProfilesLoading(false);
      return undefined;
    }

    let cancelled = false;
    setTestDataProfilesLoading(true);
    githubApi.listTestDataProfiles(projectId, trimmedRepoName, branchRef)
      .then((response) => {
        if (!cancelled) setTestDataProfiles(response.data);
      })
      .catch(() => {
        if (!cancelled) setTestDataProfiles([]);
      })
      .finally(() => {
        if (!cancelled) setTestDataProfilesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, trimmedRepoName, branchRef, canLoadTestDataProfiles]);

  const setManualTestDataForJob = (jobId: string, manual: boolean) => {
    setManualTestDataJobs((current) => {
      const next = new Set(current);
      if (manual) next.add(jobId);
      else next.delete(jobId);
      return next;
    });
  };

  const currentLayout = useMemo(() => {
    const normalized = normalizeExecutionLayout(layout);
    return {
      ...normalized,
      phases: orderPhasesForExecution(normalized.phases ?? [], (phase) => phase.name),
    };
  }, [layout]);

  const outlineCounts = useMemo(
    () => buildOutlineRowCountByCase(testCases, selectedTestCaseIds),
    [testCases, selectedTestCaseIds],
  );

  const outlineSelectionList = useMemo(
    () => buildOutlineSelectionList(outlineSelections),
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
    return validateLayoutAgainstCaseSelection({
      layout,
      testCases,
      selectedTestCaseIds,
      outlineSelections,
    });
  }, [layout, outlineCounts, outlineSelectionList, selectedTestCaseIds]);

  const groupedValidationIssues = useMemo(
    () => groupLayoutValidationIssues(validationIssues),
    [validationIssues],
  );

  const mode = readPlanAutomationMode(currentLayout.planEnv);

  const updateLayout = (next: ExecutionLayout) => {
    onChange({
      ...normalizeExecutionLayout(next),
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
      ...currentLayout,
      planEnv: applyAutomationModeToPlanEnv(currentLayout.planEnv, nextMode, { projectId: String(projectId) })
        .concat([{ key: JOB_PLAN_TESTSAURUS_PLAN_KEY, value: '1' }]),
      jobs: currentLayout.jobs.map((job) => ({
        ...job,
        env: applyAutomationModeToJobEnv(job.env, nextMode),
      })),
    });
  };

  const updateJob = (index: number, job: ExecutionLayoutJob) => {
    const jobs = [...currentLayout.jobs];
    jobs[index] = job;
    updateLayout({ ...currentLayout, jobs });
  };

  const addJob = (phase: ExecutionLayoutPhase) => {
    const nextIndex = currentLayout.jobs.length + 1;
    updateLayout({
      ...currentLayout,
      jobs: [
        ...currentLayout.jobs,
        {
          id: `job-${Date.now()}-${nextIndex}`,
          name: `Job ${nextIndex}`,
          phaseId: phase.id,
          phase: phase.name,
          env: applyAutomationModeToJobEnv([], mode),
          assignments: [],
        },
      ],
    });
  };

  const removeJob = (index: number) => {
    if (currentLayout.jobs.length <= 1) return;
    updateLayout({ ...currentLayout, jobs: currentLayout.jobs.filter((_, jobIndex) => jobIndex !== index) });
  };

  const addPhase = () => {
    const nextNumber = currentLayout.phases!.length + 1;
    const phase = { id: `phase-${Date.now()}-${nextNumber}`, name: `Phase ${nextNumber}` };
    updateLayout({ ...currentLayout, phases: [...currentLayout.phases!, phase] });
  };

  const updatePhase = (index: number, name: string) => {
    const phases = [...currentLayout.phases!];
    const phase = phases[index];
    phases[index] = { ...phase, name };
    updateLayout({
      ...currentLayout,
      phases,
      jobs: currentLayout.jobs.map((job) => job.phaseId === phase.id ? { ...job, phase: name } : job),
    });
  };

  const movePhase = (index: number, offset: -1 | 1) => {
    const target = index + offset;
    if (target < 0 || target >= currentLayout.phases!.length) return;
    const phases = [...currentLayout.phases!];
    if (isStandardJobPhase(phases[index].name) || isStandardJobPhase(phases[target].name)) return;
    [phases[index], phases[target]] = [phases[target], phases[index]];
    updateLayout({ ...currentLayout, phases });
  };

  const removePhase = (phaseId: string) => {
    if (currentLayout.phases!.length <= 1 || currentLayout.jobs.some((job) => job.phaseId === phaseId)) return;
    updateLayout({ ...currentLayout, phases: currentLayout.phases!.filter((phase) => phase.id !== phaseId) });
  };

  const moveJob = (index: number, offset: -1 | 1) => {
    const job = currentLayout.jobs[index];
    const phaseJobs = currentLayout.jobs
      .map((candidate, jobIndex) => ({ candidate, jobIndex }))
      .filter(({ candidate }) => candidate.phaseId === job.phaseId);
    const phasePosition = phaseJobs.findIndex(({ jobIndex }) => jobIndex === index);
    const target = phaseJobs[phasePosition + offset];
    if (!target) return;
    const jobs = [...currentLayout.jobs];
    [jobs[index], jobs[target.jobIndex]] = [jobs[target.jobIndex], jobs[index]];
    updateLayout({ ...currentLayout, jobs });
  };

  const moveJobToPhase = (jobIndex: number, phaseId: string) => {
    const job = currentLayout.jobs[jobIndex];
    const phase = currentLayout.phases!.find((candidate) => candidate.id === phaseId);
    if (!phase) return;
    updateJob(jobIndex, { ...job, phaseId, phase: phase.name });
  };

  const openAssignmentDialog = (jobIndex?: number) => {
    onInteract?.();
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
              value={currentLayout.planKey}
              onChange={(event) => updateLayout({ ...currentLayout, planKey: event.target.value })}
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
            {visiblePlanEnv(currentLayout.planEnv).map((entry) => (
              <div key={entry.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2">
                <span className="self-center font-mono text-xs text-[var(--muted-foreground)]">{entry.key}</span>
                <Input
                  className={ENV_INPUT_CLASS}
                  value={entry.value}
                  onChange={(event) => updateLayout({
                    ...currentLayout,
                    planEnv: writeEnv(currentLayout.planEnv, entry.key, event.target.value),
                  })}
                />
              </div>
            ))}
          </div>
        </div>

        <ExecutionLayoutSummary summary={assignmentSummary} />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-[var(--ink)]">Phases</span>
          <Button type="button" variant="outline" size="xs" onClick={addPhase} data-testid="execution-layout-add-phase">
            <Plus data-icon="inline-start" />Add phase
          </Button>
        </div>

        <div className="flex flex-col gap-2" data-testid="execution-layout-phases">
          <p className="text-xs text-[var(--muted-foreground)]">{PHASE_EXECUTION_HELP}</p>
          {currentLayout.phases!.map((phase, phaseIndex) => {
            const phaseJobs = currentLayout.jobs.filter((job) => job.phaseId === phase.id);
            return (
              <div key={phase.id} className="flex flex-wrap items-center gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-2" data-testid={`execution-layout-phase-${phase.id}`}>
                <Input
                  value={phase.name}
                  onChange={(event) => updatePhase(phaseIndex, event.target.value)}
                  aria-label={`Phase ${phaseIndex + 1} name`}
                  data-testid={`execution-layout-phase-name-${phase.id}`}
                />
                <span className="text-xs text-[var(--muted-foreground)]">{phaseJobs.length} job{phaseJobs.length === 1 ? '' : 's'}</span>
                {!isStandardJobPhase(phase.name) && (
                  <>
                    <Button type="button" variant="ghost" size="xs" disabled={phaseIndex === 0 || isStandardJobPhase(currentLayout.phases![phaseIndex - 1].name)} onClick={() => movePhase(phaseIndex, -1)} aria-label={`Move ${phase.name} up`}>
                      <ArrowUp data-icon="inline-start" />
                    </Button>
                    <Button type="button" variant="ghost" size="xs" disabled={phaseIndex === currentLayout.phases!.length - 1} onClick={() => movePhase(phaseIndex, 1)} aria-label={`Move ${phase.name} down`}>
                      <ArrowDown data-icon="inline-start" />
                    </Button>
                  </>
                )}
                <Button type="button" variant="ghost" size="xs" disabled={phaseJobs.length > 0 || currentLayout.phases!.length <= 1} onClick={() => removePhase(phase.id)} aria-label={`Remove ${phase.name}`}>
                  <Trash2 className="size-4 text-[var(--destructive)]" />
                </Button>
                <Button type="button" variant="outline" size="xs" onClick={() => addJob(phase)} data-testid={`execution-layout-add-job-${phase.id}`}>
                  <Plus data-icon="inline-start" />Add job
                </Button>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-[var(--ink)]">Jobs</span>
          <Button type="button" variant="outline" size="xs" onClick={() => openAssignmentDialog()} data-testid="execution-layout-manage-assignments">
            <ListChecks data-icon="inline-start" />Manage assignments
          </Button>
        </div>

        <div className="flex flex-col gap-3">
          {currentLayout.phases!.map((phase) => {
            const phaseJobs = currentLayout.jobs
              .map((job, jobIndex) => ({ job, jobIndex }))
              .filter(({ job }) => job.phaseId === phase.id);
            return (
              <section key={phase.id} className="flex flex-col gap-2" data-testid={`execution-layout-phase-jobs-${phase.id}`}>
                <h4 className="text-xs font-semibold text-[var(--muted-foreground)]">{phase.name} jobs</h4>
                {phaseJobs.map(({ job, jobIndex }, siblingPosition) => {
                  const assignedCount = jobAssignmentCount(job);
                  const missingEnv = jobMissingRequiredEnv(job);
            return (
              <article
                key={job.id ?? jobIndex}
                className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3"
                data-testid={`execution-layout-job-${jobIndex}`}
              >
                <div className="mb-3 grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto_auto]">
                  <Input
                    value={job.name}
                    onChange={(event) => updateJob(jobIndex, { ...job, name: event.target.value })}
                    placeholder="Job name"
                  />
                  <Select
                    value={job.phaseId}
                    onValueChange={(value) => moveJobToPhase(jobIndex, value)}
                  >
                    <SelectTrigger aria-label={`Phase for ${job.name}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {currentLayout.phases!.map((candidate) => (
                        <SelectItem key={candidate.id} value={candidate.id}>{candidate.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button type="button" variant="ghost" size="xs" disabled={siblingPosition <= 0} onClick={() => moveJob(jobIndex, -1)} aria-label={`Move ${job.name} up in ${phase.name}`}>
                    <ArrowUp className="size-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="xs" disabled={siblingPosition === phaseJobs.length - 1} onClick={() => moveJob(jobIndex, 1)} aria-label={`Move ${job.name} down in ${phase.name}`}>
                    <ArrowDown className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={currentLayout.jobs.length <= 1}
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
                      <div key={entry.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2">
                        <span className="self-center font-mono text-xs text-[var(--muted-foreground)]">
                          {entry.key}
                          {JOB_PLAN_REQUIRED_JOB_ENV_KEYS.includes(entry.key as typeof JOB_PLAN_REQUIRED_JOB_ENV_KEYS[number]) ? ' *' : ''}
                        </span>
                        {entry.key === TEST_DATA_ENV_KEY && canLoadTestDataProfiles ? (
                          <TestDataEnvField
                            value={entry.value}
                            profiles={testDataProfiles}
                            loading={testDataProfilesLoading}
                            usePicker={canLoadTestDataProfiles}
                            manualEntry={manualTestDataJobs.has(job.id ?? String(jobIndex))}
                            repoName={trimmedRepoName}
                            branchRef={branchRef}
                            onChange={(nextValue) => updateJob(jobIndex, {
                              ...job,
                              env: writeEnv(job.env, entry.key, nextValue),
                            })}
                            onManualEntryChange={(manual) => setManualTestDataForJob(job.id ?? String(jobIndex), manual)}
                          />
                        ) : (
                          <Input
                            className={ENV_INPUT_CLASS}
                            value={entry.value}
                            onChange={(event) => updateJob(jobIndex, {
                              ...job,
                              env: writeEnv(job.env, entry.key, event.target.value),
                            })}
                            data-testid={entry.key === TEST_DATA_ENV_KEY ? 'execution-layout-test-data-input' : undefined}
                          />
                        )}
                      </div>
                    ))}
                </div>
              </article>
            );
                })}
              </section>
            );
          })}
        </div>

        {showValidation && groupedValidationIssues.length > 0 && (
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
        layout={currentLayout}
        onChange={updateLayout}
        folders={folders}
        testCases={testCases}
        selectedTestCaseIds={selectedTestCaseIds}
        outlineSelections={outlineSelections}
        outlineRowCountByCase={outlineCounts}
        initialJobIndex={assignmentJobIndex}
      />
    </>
  );
}
