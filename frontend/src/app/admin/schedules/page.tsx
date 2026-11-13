'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import InputField from '@/components/ui/Input';
import NativeSelect from '@/components/ui/Select';
import CronHelp from '@/components/scheduler/CronHelp';
import { schedulesApi, type Schedule, type ScheduleExecution } from '@/lib/api/schedules';
import {
  DEFAULT_AUTOMATION_INACTIVITY_DAYS,
  formatAutomationHealthCheckResult,
  isAutomationHealthCheckJobType,
  readInactivityDaysFromPayload,
  validateInactivityDaysInput,
  DEFAULT_HUNG_BUILD_MAX_AGE_HOURS,
  isHungBuildCleanupJobType,
  parseHungBuildCleanupPayload,
  readHungBuildMaxAgeHours,
  DEFAULT_GITHUB_BUILD_RECONCILE_GRACE_MINUTES,
  isGithubBuildReconcileJobType,
  parseGithubBuildReconcilePayload,
  readGithubBuildReconcileGraceMinutes,
} from '@testsaurus/shared';
import { useAppStore } from '@/store';

function formatDate(value: string | null | undefined) {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString();
}

const TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Asia/Shanghai',
  'Australia/Sydney',
  'Asia/Jakarta',
];

export default function AdminSchedulesPage() {
  const router = useRouter();
  const { currentUser, userReady } = useAppStore();
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [executions, setExecutions] = useState<Record<string, ScheduleExecution[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [triggeringId, setTriggeringId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editCron, setEditCron] = useState('');
  const [editTimezone, setEditTimezone] = useState('UTC');
  const [editEnabled, setEditEnabled] = useState(true);
  const [editInactivityDays, setEditInactivityDays] = useState(String(DEFAULT_AUTOMATION_INACTIVITY_DAYS));
  const [editMaxAgeHours, setEditMaxAgeHours] = useState(String(DEFAULT_HUNG_BUILD_MAX_AGE_HOURS));
  const [editGraceMinutes, setEditGraceMinutes] = useState(String(DEFAULT_GITHUB_BUILD_RECONCILE_GRACE_MINUTES));
  const [saving, setSaving] = useState(false);

  const isSuperAdmin = currentUser?.isSuperAdmin ?? false;

  useEffect(() => {
    if (!userReady) return;
    if (!isSuperAdmin) {
      router.replace('/');
      return;
    }
    load();
  }, [isSuperAdmin, router, userReady]);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await schedulesApi.list();
      const list = res.data;
      setSchedules(list);

      const execMap: Record<string, ScheduleExecution[]> = {};
      await Promise.all(
        list.map(async (s) => {
          try {
            const execRes = await schedulesApi.executions(s.id);
            execMap[s.id] = execRes.data;
          } catch {
            execMap[s.id] = [];
          }
        })
      );
      setExecutions(execMap);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load schedules.');
    } finally {
      setLoading(false);
    }
  }

  function startEdit(schedule: Schedule) {
    setEditingId(schedule.id);
    setEditName(schedule.name);
    setEditCron(schedule.cronExpression);
    setEditTimezone(schedule.timezone);
    setEditEnabled(schedule.isEnabled);
    setEditInactivityDays(String(readInactivityDaysFromPayload(schedule.payload)));
    setEditMaxAgeHours(String(readHungBuildMaxAgeHours(schedule.payload)));
    setEditGraceMinutes(String(readGithubBuildReconcileGraceMinutes(schedule.payload)));
    setExpandedId(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditName('');
    setEditCron('');
    setEditTimezone('UTC');
    setEditEnabled(true);
    setEditInactivityDays(String(DEFAULT_AUTOMATION_INACTIVITY_DAYS));
    setEditMaxAgeHours(String(DEFAULT_HUNG_BUILD_MAX_AGE_HOURS));
    setEditGraceMinutes(String(DEFAULT_GITHUB_BUILD_RECONCILE_GRACE_MINUTES));
  }

  async function handleSaveEdit(schedule: Schedule) {
    if (isAutomationHealthCheckJobType(schedule.jobType)) {
      const validationError = validateInactivityDaysInput(editInactivityDays);
      if (validationError) {
        setError(validationError);
        return;
      }
    }
    const inactivityDays = Number(editInactivityDays);
    if (isHungBuildCleanupJobType(schedule.jobType)) {
      try {
        parseHungBuildCleanupPayload({ maxAgeHours: Number(editMaxAgeHours) });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Invalid timeout hours');
        return;
      }
    }
    if (isGithubBuildReconcileJobType(schedule.jobType)) {
      try {
        parseGithubBuildReconcilePayload({ graceMinutes: Number(editGraceMinutes) });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Invalid grace minutes');
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      const body: Parameters<typeof schedulesApi.update>[1] = {
        name: editName.trim(),
        cronExpression: editCron.trim(),
        timezone: editTimezone,
        isEnabled: editEnabled,
      };
      if (isAutomationHealthCheckJobType(schedule.jobType)) {
        body.payload = { inactivityDays };
      }
      if (isHungBuildCleanupJobType(schedule.jobType)) {
        body.payload = { maxAgeHours: Number(editMaxAgeHours) };
      }
      if (isGithubBuildReconcileJobType(schedule.jobType)) {
        body.payload = { graceMinutes: Number(editGraceMinutes) };
      }
      await schedulesApi.update(schedule.id, body);
      cancelEdit();
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update schedule.');
    } finally {
      setSaving(false);
    }
  }

  async function handleTrigger(id: string) {
    setTriggeringId(id);
    setError(null);
    try {
      await schedulesApi.trigger(id);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to trigger schedule.');
    } finally {
      setTriggeringId(null);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    setError(null);
    try {
      await schedulesApi.remove(id);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to delete schedule.');
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  }

  async function handleToggle(id: string, enabled: boolean) {
    setError(null);
    try {
      await schedulesApi.update(id, { isEnabled: enabled });
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update schedule.');
    }
  }

  if (!userReady || !isSuperAdmin) {
    return (
      <div className="mx-auto max-w-6xl p-8">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-[var(--ink)]">Schedules</h1>
        <Button size="sm" onClick={() => load()}>
          Refresh
        </Button>
      </div>

      {error && (
        <div className="mb-4 rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-[var(--muted)]">
          <Spinner className="mx-auto mb-2" />
          Loading schedules…
        </div>
      ) : schedules.length === 0 ? (
        <div className="rounded-[var(--rounded-lg)] border border-dashed border-[var(--hairline)] bg-[var(--canvas-soft)] p-12 text-center text-sm text-[var(--muted)]">
          No schedules configured.
        </div>
      ) : (
        <div className="space-y-3">
          {schedules.map((schedule) => {
            const recentExecs = executions[schedule.id] ?? [];
            const isExpanded = expandedId === schedule.id;
            const isEditing = editingId === schedule.id;
            return (
              <div
                key={schedule.id}
                className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]"
              >
                <div className="flex items-start justify-between gap-4 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">{schedule.name}</span>
                      <span className="rounded-full bg-[var(--surface-strong)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                        {schedule.jobType}
                      </span>
                      {schedule.isEnabled ? (
                        <span className="rounded-full bg-[var(--semantic-success)]/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--semantic-success)]">
                          Active
                        </span>
                      ) : (
                        <span className="rounded-full bg-[var(--surface-strong)] px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--muted)]">
                          Disabled
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[var(--body)]">
                      <span>
                        Cron: <code className="rounded bg-[var(--canvas-soft)] px-1 py-0.5 text-xs font-mono text-[var(--ink)]">{schedule.cronExpression}</code>
                      </span>
                      <span>Timezone: {schedule.timezone}</span>
                      {schedule.projectId && <span>Project: #{schedule.projectId}</span>}
                      <span>Runs: {schedule.executionCount}</span>
                      {isAutomationHealthCheckJobType(schedule.jobType) && (
                        <span>Inactivity days: {readInactivityDaysFromPayload(schedule.payload)}</span>
                      )}
                      {isHungBuildCleanupJobType(schedule.jobType) && (
                        <span>Build timeout: {readHungBuildMaxAgeHours(schedule.payload)} hours</span>
                      )}
                      {isGithubBuildReconcileJobType(schedule.jobType) && (
                        <span>Grace period: {readGithubBuildReconcileGraceMinutes(schedule.payload)} minutes</span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
                      <span>Last run: {formatDate(schedule.lastRunAt)}</span>
                      <span>Next run: {formatDate(schedule.nextRunAt)}</span>
                    </div>
                    {schedule.lastErrorMessage && (
                      <div className="mt-2 rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-2 py-1 text-xs text-[var(--destructive)]">
                        Last error: {schedule.lastErrorMessage}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => startEdit(schedule)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => handleTrigger(schedule.id)}
                      disabled={triggeringId === schedule.id}
                    >
                      {triggeringId === schedule.id ? <Spinner className="mr-1" /> : null}
                      Trigger
                    </Button>
                    <Button
                      size="xs"
                      variant={schedule.isEnabled ? 'subtle' : 'outline'}
                      onClick={() => handleToggle(schedule.id, !schedule.isEnabled)}
                    >
                      {schedule.isEnabled ? 'Disable' : 'Enable'}
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => setExpandedId(isExpanded ? null : schedule.id)}
                    >
                      {isExpanded ? 'Hide' : 'History'}
                    </Button>
                    <Button
                      size="xs"
                      variant="destructive"
                      onClick={() => setConfirmDeleteId(schedule.id)}
                      disabled={deletingId === schedule.id}
                    >
                      {deletingId === schedule.id ? <Spinner className="mr-1" /> : null}
                      Delete
                    </Button>
                  </div>
                </div>

                {isEditing && (
                  <div className="border-t border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
                    <h4 className="mb-3 text-sm font-semibold text-[var(--ink)]">Edit Schedule</h4>
                    <div className="space-y-3">
                      <InputField
                        label="Name"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        required
                      />
                      <InputField
                        label="Cron expression"
                        value={editCron}
                        onChange={(e) => setEditCron(e.target.value)}
                        required
                      />
                      <CronHelp onSelect={(v) => setEditCron(v)} />
                      <NativeSelect
                        label="Timezone"
                        value={editTimezone}
                        onChange={(e) => setEditTimezone(e.target.value)}
                      >
                        {TIMEZONES.map((tz) => (
                          <option key={tz} value={tz}>{tz}</option>
                        ))}
                      </NativeSelect>
                      {isAutomationHealthCheckJobType(schedule.jobType) && (
                        <InputField
                          label="Inactivity days"
                          type="number"
                          min={1}
                          step={1}
                          value={editInactivityDays}
                          onChange={(e) => setEditInactivityDays(e.target.value)}
                          required
                        />
                      )}
                      {isHungBuildCleanupJobType(schedule.jobType) && (
                        <div className="space-y-1">
                          <InputField
                            label="Build timeout hours"
                            type="number"
                            min={1}
                            max={8760}
                            step={1}
                            value={editMaxAgeHours}
                            onChange={(e) => setEditMaxAgeHours(e.target.value)}
                            required
                          />
                          <p className="text-xs text-[var(--muted)]">
                            Marks unfinished automated builds as timed out after this many hours with no updates.
                            GitHub workflows continue independently.
                          </p>
                        </div>
                      )}
                      {isGithubBuildReconcileJobType(schedule.jobType) && (
                        <div className="space-y-1">
                          <InputField
                            label="Grace period minutes"
                            type="number"
                            min={1}
                            max={1440}
                            step={1}
                            value={editGraceMinutes}
                            onChange={(e) => setEditGraceMinutes(e.target.value)}
                            required
                          />
                          <p className="text-xs text-[var(--muted)]">
                            Closes automated builds whose GitHub workflow finished without sending results,
                            once it has been finished for this many minutes.
                          </p>
                        </div>
                      )}
                      <label className="flex items-center gap-2 text-sm text-[var(--body)]">
                        <input
                          type="checkbox"
                          checked={editEnabled}
                          onChange={(e) => setEditEnabled(e.target.checked)}
                          className="h-4 w-4 rounded border-[var(--hairline)] text-[var(--primary)]"
                        />
                        Enabled
                      </label>
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={cancelEdit}>
                          Cancel
                        </Button>
                        <Button type="button" size="sm" disabled={saving} onClick={() => handleSaveEdit(schedule)}>
                          {saving ? <Spinner className="mr-1" /> : null}
                          Save Changes
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {isExpanded && !isEditing && (
                  <div className="border-t border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
                    <h4 className="mb-2 text-sm font-semibold text-[var(--ink)]">Recent Executions</h4>
                    {recentExecs.length === 0 ? (
                      <p className="text-sm text-[var(--muted)]">No executions yet.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-[var(--hairline)] text-left text-xs text-[var(--muted)]">
                              <th className="pb-2 pr-4">Status</th>
                              <th className="pb-2 pr-4">Started</th>
                              <th className="pb-2 pr-4">Finished</th>
                              <th className="pb-2 pr-4">Result</th>
                              <th className="pb-2">Error</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--hairline-soft)]">
                            {recentExecs.map((exec) => (
                              <tr key={exec.id}>
                                <td className="py-2 pr-4">
                                  <span
                                    className={
                                      exec.status === 'completed'
                                        ? 'inline-flex items-center rounded-full bg-[var(--semantic-success)]/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--semantic-success)]'
                                        : exec.status === 'failed'
                                        ? 'inline-flex items-center rounded-full bg-[var(--destructive)]/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--destructive)]'
                                        : 'inline-flex items-center rounded-full bg-[var(--surface-strong)] px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--muted)]'
                                    }
                                  >
                                    {exec.status}
                                  </span>
                                </td>
                                <td className="py-2 pr-4 text-[var(--body)]">{formatDate(exec.startedAt)}</td>
                                <td className="py-2 pr-4 text-[var(--body)]">{formatDate(exec.finishedAt)}</td>
                                <td className="py-2 pr-4 text-xs text-[var(--body)]">
                                  {isAutomationHealthCheckJobType(schedule.jobType)
                                    ? formatAutomationHealthCheckResult(exec.result as never)
                                    : exec.result
                                      ? JSON.stringify(exec.result)
                                      : '-'}
                                </td>
                                <td className="py-2 text-[var(--destructive)]">{exec.error ?? '-'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={!!confirmDeleteId}
        title="Delete Schedule"
        description="This schedule and its execution history will be permanently removed."
        confirmLabel="Delete"
        onConfirm={() => confirmDeleteId && handleDelete(confirmDeleteId)}
        onCancel={() => setConfirmDeleteId(null)}
      />
    </div>
  );
}
