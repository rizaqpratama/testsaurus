'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ExecutionLayoutJob, Folder, TestCase, TestDataProfileSummary, TestRunAutomationConfiguration } from '@/types';
import { applyAutomationModeToJobEnv, normalizeExecutionLayout, JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS, JOB_PLAN_PHASES, JOB_PLAN_REQUIRED_JOB_ENV_KEYS, readPlanAutomationMode } from '@/types';
import { ApiError } from '@/lib/api/client';
import { foldersApi } from '@/lib/api/folders';
import { githubApi } from '@/lib/api/github';
import { testRunsApi } from '@/lib/api/test-runs';
import { Scope } from '@/lib/scopes';
import { useHasScope } from '@/lib/useProjectScope';
import { useUnsavedJobChanges } from '@/lib/useUnsavedJobChanges';
import { allowAppNavigation } from '@/lib/navigation-guard';
import { buildJobSettingsUpdate, jobSettingsMembership, otherJobAnnotations } from '@/lib/job-settings-selection';
import { validateLayoutAgainstCaseSelection } from '@/lib/execution-layout-selection';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import ScopeRemovalsBanner from './ScopeRemovalsBanner';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/Field';
import Input from '@/components/ui/Input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import Spinner from '@/components/ui/Spinner';
import TestCaseSelectionExplorer from '@/components/test-cases/TestCaseSelectionExplorer';
import { flattenFolders, loadCasesByIds } from '@/lib/test-run-configuration';
import { ENV_INPUT_CLASS, TestDataEnvField, writeEnv } from './ExecutionJobEnvironment';

export default function TestRunJobSettings({ projectId, runId, jobId }: { projectId: number; runId: number; jobId: string }) {
  const router = useRouter();
  const canRead = useHasScope(Scope.READ_TEST_RUNS);
  const canEdit = useHasScope(Scope.WRITE_TEST_RUNS);
  const settingsHref = `/projects/${projectId}/test-runs/${runId}/settings`;
  const [configuration, setConfiguration] = useState<TestRunAutomationConfiguration | null>(null);
  const [job, setJob] = useState<ExecutionLayoutJob | null>(null);
  const [selection, setSelection] = useState<{ testCaseIds: number[]; outlineSelections: Record<number, number[]> }>({ testCaseIds: [], outlineSelections: {} });
  const [cases, setCases] = useState<TestCase[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmReassignment, setConfirmReassignment] = useState(false);
  const [profiles, setProfiles] = useState<TestDataProfileSummary[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [profilesError, setProfilesError] = useState<string | null>(null);
  const [manualTestData, setManualTestData] = useState(false);

  useEffect(() => {
    if (!canRead) return;
    let active = true;
    setLoading(true); setLoadError(null); setConfiguration(null); setJob(null);
    setError(null); setConflict(false); setSaved(false);
    setManualTestData(false); setConfirmReassignment(false);
    (async () => {
      if (![projectId, runId].every((id) => Number.isSafeInteger(id) && id > 0)) throw new Error('Invalid project or test run.');
      const run = (await testRunsApi.get(runId)).data;
      if (run.projectId !== projectId || run.executionMode !== 'automated') throw new Error('This automated test run is not available in this project.');
      const next = (await testRunsApi.getAutomationConfiguration(runId)).data;
      if (next.testRunId !== runId) throw new Error('Test run configuration is unavailable.');
      if (next.executionLayout) next.executionLayout = normalizeExecutionLayout(next.executionLayout);
      const nextJob = next.executionLayout?.jobs.find((entry) => entry.id === jobId);
      if (!nextJob) throw new Error('Job not found. It may have been deleted.');
      const [tree, folderCounts, configuredCases] = await Promise.all([
        foldersApi.getTree(projectId, next.testSuiteId), foldersApi.getTestCaseCounts(projectId), loadCasesByIds(next.testCaseIds),
      ]);
      if (!active) return;
      setConfiguration(next); setJob(structuredClone(nextJob));
      setSelection(jobSettingsMembership(next, jobId, configuredCases));
      setCases(configuredCases); setFolders(flattenFolders(tree.data)); setCounts(folderCounts.data);
    })().catch((cause: unknown) => { if (active) setLoadError(cause instanceof Error ? cause.message : 'Unable to load job settings.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canRead, projectId, runId, jobId, reload]);

  const repo = configuration?.workflow?.githubRepoName?.trim() ?? '';
  const branch = configuration?.branch ?? '';
  useEffect(() => {
    if (!canRead || !canEdit || !repo) { setProfiles([]); setProfilesLoading(false); return; }
    let active = true;
    setProfilesLoading(true); setProfilesError(null);
    githubApi.listTestDataProfiles(projectId, repo, branch).then((response) => { if (active) setProfiles(response.data); })
      .catch((cause: unknown) => { if (active) setProfilesError(cause instanceof Error ? cause.message : 'Unable to load test data profiles.'); })
      .finally(() => { if (active) setProfilesLoading(false); });
    return () => { active = false; };
  }, [canRead, canEdit, projectId, repo, branch]);

  const mergeCases = useCallback((loaded: TestCase[]) => {
    if (!loaded.length) return;
    setCases((current) => {
      const byId = new Map(current.map((entry) => [entry.id, entry]));
      loaded.forEach((entry) => byId.set(entry.id, entry));
      return [...byId.values()];
    });
  }, []);
  const baseline = useMemo(() => configuration ? jobSettingsMembership(configuration, jobId, cases) : null, [configuration, jobId, cases]);
  const originalJob = configuration?.executionLayout?.jobs.find((entry) => entry.id === jobId);
  const dirty = Boolean(configuration && job && (JSON.stringify(job) !== JSON.stringify(originalJob) || JSON.stringify(selection) !== JSON.stringify(baseline)));
  useUnsavedJobChanges(dirty || saving);
  const update = useMemo(() => configuration && job ? buildJobSettingsUpdate({ configuration, job, selected: selection.testCaseIds, outlines: selection.outlineSelections, cases }) : null, [configuration, job, selection, cases]);
  const annotations = useMemo(() => configuration ? otherJobAnnotations(configuration, jobId, cases) : {}, [configuration, jobId, cases]);
  const missingCases = Boolean(configuration && [...configuration.testCaseIds, ...selection.testCaseIds].some((id) => !cases.some((entry) => entry.id === id)));
  const validation = useMemo(() => update ? validateLayoutAgainstCaseSelection({ layout: update.layout, testCases: cases, selectedTestCaseIds: update.testCaseIds, outlineSelections: update.outlineSelections }) : [], [update, cases]);
  const mode = readPlanAutomationMode(configuration?.executionLayout?.planEnv ?? []);
  const visibleEnv = job ? applyAutomationModeToJobEnv(job.env, mode).filter((entry) => !JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS.includes(entry.key as typeof JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS[number]) || mode === 'mobile') : [];
  const phases = [...new Set([...JOB_PLAN_PHASES, ...(configuration?.executionLayout?.phases ?? []).map((entry) => entry.name), ...(job ? [job.phase] : [])])];

  async function save() {
    if (!canEdit || pending.current || !configuration || !job || !update || missingCases || validation.length || !configuration.testSuiteWorkflowId) return;
    pending.current = true; setSaving(true); setError(null); setConflict(false); setSaved(false);
    try {
      const response = await testRunsApi.updateAutomationConfiguration(runId, {
        expectedVersion: configuration.version,
        name: configuration.name, description: configuration.description,
        testSuiteWorkflowId: configuration.testSuiteWorkflowId, branch: configuration.branch, commit: configuration.commit,
        executionLayout: update.layout, testCaseIds: update.testCaseIds,
        outlineSelections: Object.entries(update.outlineSelections).map(([id, rowIndexes]) => ({ testCaseId: Number(id), rowIndexes })),
      });
      const nextJob = response.data.executionLayout?.jobs.find((entry) => entry.id === jobId);
      if (!nextJob) throw new Error('The saved job is no longer available. Reload the latest settings.');
      setConfiguration(response.data); setJob(structuredClone(nextJob));
      setSelection(jobSettingsMembership(response.data, jobId, cases)); setSaved(true); setConfirmReassignment(false);
    } catch (cause) {
      setConflict(cause instanceof ApiError && cause.status === 409);
      setError(cause instanceof Error ? cause.message : 'Unable to save job settings.');
      setConfirmReassignment(false);
    } finally { pending.current = false; setSaving(false); }
  }

  function cancel() {
    if (saving || dirty && !window.confirm('Discard unsaved job settings changes?')) return;
    router.push(settingsHref);
  }
  function switchJob(nextJobId: string) {
    if (saving || pending.current || nextJobId === jobId || !configuration?.executionLayout?.jobs.some((entry) => entry.id === nextJobId)) return;
    const href = `${settingsHref}/jobs/${encodeURIComponent(nextJobId)}`;
    if (allowAppNavigation(href)) router.push(href);
  }
  function reloadLatest() {
    if (dirty && !window.confirm('Discard this draft and reload the latest job settings?')) return;
    setReload((value) => value + 1);
  }

  if (!canRead) return <Alert variant="destructive"><AlertTitle>Job unavailable</AlertTitle><AlertDescription>You do not have permission to read test runs in this project.</AlertDescription></Alert>;
  if (loading) return <div role="status" className="flex justify-center py-10"><Spinner /><span className="sr-only">Loading job settings…</span></div>;
  if (loadError || !configuration || !job) return <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-8"><Alert variant="destructive"><AlertTitle>Job unavailable</AlertTitle><AlertDescription>{loadError ?? 'Unable to load job settings.'}</AlertDescription></Alert><Button onClick={reloadLatest} variant="outline">Retry</Button><Link href={settingsHref} className="text-sm text-[var(--primary)] underline">Back to run settings</Link></div>;

  return <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-8">
    <Link href={settingsHref} className="w-fit text-sm text-[var(--primary)] underline underline-offset-4">← Back to run settings</Link>
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0"><p className="text-sm text-[var(--muted-foreground)]">{configuration.name}</p><h1 className="break-words text-2xl font-semibold text-[var(--ink)]">Job settings: {originalJob?.name}</h1></div>
      <nav aria-label="Job navigation" className="w-full sm:w-72 sm:shrink-0">
        <Field>
          <FieldLabel htmlFor="configure-job">Configure job</FieldLabel>
          <Select value={jobId} onValueChange={switchJob} disabled={saving}>
            <SelectTrigger id="configure-job"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>
              {configuration.executionLayout?.jobs.filter((entry) => entry.id).map((entry) => <SelectItem key={entry.id} value={entry.id!}>{entry.name} · {entry.phase}</SelectItem>)}
            </SelectGroup></SelectContent>
          </Select>
        </Field>
      </nav>
    </div>
    <Alert><AlertTitle>Future new builds</AlertTitle><AlertDescription>Saved changes apply to future new builds. Existing execution snapshots and reruns keep their original settings.</AlertDescription></Alert>
    <ScopeRemovalsBanner projectId={projectId} jobName={originalJob?.name} removals={configuration.scopeRemovals ?? []} emptyJobs={configuration.emptyJobs ?? []} onChanged={reloadLatest} />
    {!canEdit && <p className="text-sm text-[var(--muted-foreground)]">Read-only job settings.</p>}
    {error && <Alert variant="destructive"><AlertTitle>{conflict ? 'Configuration changed' : 'Save failed'}</AlertTitle><AlertDescription>{error}{conflict && <Button variant="outline" onClick={reloadLatest}>Reload latest settings</Button>}</AlertDescription></Alert>}
    {saved && <p role="status" className="text-sm text-[var(--body)]">Saved. Changes apply to future new builds.</p>}
    <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4" aria-label="Job configuration">
      <fieldset disabled={!canEdit || saving} className="flex min-w-0 flex-col gap-4">
        <legend className="sr-only">Job configuration</legend>
        <FieldGroup>
          <Field><FieldLabel htmlFor="job-name">Job name</FieldLabel><Input id="job-name" value={job.name} onChange={(event) => { setJob({ ...job, name: event.target.value }); setSaved(false); }} /></Field>
          <Field><FieldLabel htmlFor="job-phase">Phase</FieldLabel><Select value={job.phase} disabled={!canEdit || saving} onValueChange={(phase) => { setJob({ ...job, phase, phaseId: undefined }); setSaved(false); }}><SelectTrigger id="job-phase"><SelectValue /></SelectTrigger><SelectContent><SelectGroup>{phases.map((phase) => <SelectItem key={phase} value={phase}>{phase}</SelectItem>)}</SelectGroup></SelectContent></Select></Field>
          <p className="text-xs text-[var(--muted-foreground)]">Automation mode: {mode}</p>
          {visibleEnv.map((entry) => <Field key={entry.key}><FieldLabel htmlFor={`job-env-${entry.key}`}>{entry.key}{JOB_PLAN_REQUIRED_JOB_ENV_KEYS.includes(entry.key as typeof JOB_PLAN_REQUIRED_JOB_ENV_KEYS[number]) ? ' *' : ''}</FieldLabel>
            {entry.key === 'NV_QA_TEST_DATA' && repo && canEdit ? <div><TestDataEnvField id={`job-env-${entry.key}`} value={entry.value} profiles={profiles} loading={profilesLoading} usePicker manualEntry={manualTestData} repoName={repo} branchRef={branch} onChange={(value) => { setJob({ ...job, env: writeEnv(job.env, entry.key, value) }); setSaved(false); }} onManualEntryChange={setManualTestData} loadErrorMessage={profilesError} /></div> : <Input id={`job-env-${entry.key}`} type={entry.key === 'NV_QA_PARALLEL' ? 'number' : 'text'} min={entry.key === 'NV_QA_PARALLEL' ? 1 : undefined} step={entry.key === 'NV_QA_PARALLEL' ? 1 : undefined} title={entry.key === 'NV_QA_PARALLEL' ? 'Concurrent pytest workers inside this job' : undefined} className={ENV_INPUT_CLASS} value={entry.value} onChange={(event) => { setJob({ ...job, env: writeEnv(job.env, entry.key, event.target.value) }); setSaved(false); }} />}
          </Field>)}
        </FieldGroup>
      </fieldset>
    </section>
    <section className="flex min-w-0 flex-col gap-3" aria-label="Job scenarios">
      <h2 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Selected scenarios</h2>
      <p className="text-sm text-[var(--muted-foreground)]">Checked scenarios belong to this job. Filters only change visibility. Scenarios assigned elsewhere are labelled; moving them requires confirmation when saving. Removing a scenario also removes it from the run unless another job uses it.</p>
      <TestCaseSelectionExplorer projectId={projectId} folders={folders} counts={counts} selected={selection.testCaseIds} knownTestCases={cases} onChange={(testCaseIds) => { setSelection((current) => ({ ...current, testCaseIds })); setSaved(false); }} outlineSelections={selection.outlineSelections} onOutlineSelectionsChange={(outlineSelections) => { setSelection((current) => ({ ...current, outlineSelections })); setSaved(false); }} showOutlineRows onLoadedCasesChange={mergeCases} disabled={!canEdit || saving} {...annotations} />
    </section>
    {validation.length > 0 && <Alert variant="destructive"><AlertTitle>Configuration needs attention</AlertTitle><AlertDescription><ul className="list-inside list-disc">{[...new Set(validation.map((issue) => issue.message))].map((message) => <li key={message}>{message}</li>)}</ul></AlertDescription></Alert>}
    {missingCases && <p role="status" className="text-sm text-[var(--muted-foreground)]">Loading selected scenario details…</p>}
    <div className="flex flex-wrap items-center gap-3">
      {canEdit && <Button variant="cta" disabled={!dirty || saving || conflict || missingCases || validation.length > 0 || !configuration.testSuiteWorkflowId} onClick={() => { if (update?.reassignments.length) setConfirmReassignment(true); else void save(); }}>{saving ? 'Saving…' : 'Save job'}</Button>}
      <Button variant="outline" disabled={saving} onClick={cancel}>{canEdit ? 'Cancel' : 'Back to run settings'}</Button>
      {dirty && <span className="text-sm text-[var(--muted-foreground)]">Unsaved changes</span>}
    </div>
    <ConfirmDialog open={confirmReassignment} title="Reassign scenarios?" description={<><p>{update?.reassignments.length} selected scenario{update?.reassignments.length === 1 ? '' : 's'} will move from these jobs to {job.name}:</p><ul className="list-inside list-disc">{[...new Set(update?.reassignments.map((entry) => entry.jobName) ?? [])].map((name) => <li key={name}>{name}</li>)}</ul><p>Other assignments stay unchanged.</p></>} confirmLabel="Reassign and save" confirmVariant="default" loading={saving} loadingLabel="Saving…" onConfirm={() => void save()} onCancel={() => { if (!saving) setConfirmReassignment(false); }} />
  </div>;
}
