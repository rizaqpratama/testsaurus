'use client';

import { useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import InputField from '@/components/ui/Input';
import NativeSelect from '@/components/ui/Select';
import CronHelp from '@/components/scheduler/CronHelp';
import { schedulesApi, type Schedule, type ScheduleExecution } from '@/lib/api/schedules';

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

export default function ProjectScheduleSettings({ projectId }: { projectId: number }) {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [executions, setExecutions] = useState<Record<string, ScheduleExecution[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [formName, setFormName] = useState('');
  const [formCron, setFormCron] = useState('');
  const [formTimezone, setFormTimezone] = useState('UTC');
  const [formEnabled, setFormEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  const [triggeringId, setTriggeringId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await schedulesApi.listProject(projectId);
      const list = res.data;
      setSchedules(list);

      const execMap: Record<string, ScheduleExecution[]> = {};
      await Promise.all(
        list.map(async (s) => {
          try {
            const execRes = await schedulesApi.executionsProject(projectId, s.id);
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

  useEffect(() => {
    load();
  }, [projectId]);

  function startCreate() {
    setEditingId(null);
    setFormName('');
    setFormCron('');
    setFormTimezone('UTC');
    setFormEnabled(true);
    setShowForm(true);
  }

  function startEdit(schedule: Schedule) {
    setEditingId(schedule.id);
    setFormName(schedule.name);
    setFormCron(schedule.cronExpression);
    setFormTimezone(schedule.timezone);
    setFormEnabled(schedule.isEnabled);
    setShowForm(true);
  }

  function cancelForm() {
    setShowForm(false);
    setEditingId(null);
    setFormName('');
    setFormCron('');
    setFormTimezone('UTC');
    setFormEnabled(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      if (editingId) {
        await schedulesApi.updateProject(projectId, editingId, {
          name: formName.trim(),
          cronExpression: formCron.trim(),
          timezone: formTimezone,
          isEnabled: formEnabled,
        });
        setSuccess('Schedule updated successfully.');
      } else {
        await schedulesApi.createProject(projectId, {
          name: formName.trim(),
          jobType: 'project-backup',
          payload: { projectId },
          cronExpression: formCron.trim(),
          timezone: formTimezone,
          isEnabled: formEnabled,
        });
        setSuccess('Schedule created successfully.');
      }
      cancelForm();
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : `Failed to ${editingId ? 'update' : 'create'} schedule.`);
    } finally {
      setSaving(false);
    }
  }

  async function handleTrigger(id: string) {
    setTriggeringId(id);
    setError(null);
    try {
      await schedulesApi.triggerProject(projectId, id);
      setSuccess('Backup triggered. Refresh to see results.');
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to trigger backup.');
    } finally {
      setTriggeringId(null);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    setError(null);
    try {
      await schedulesApi.removeProject(projectId, id);
      setSuccess('Schedule deleted.');
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to delete schedule.');
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-[var(--rounded-md)] bg-[var(--semantic-success)]/10 px-3 py-2 text-sm text-[var(--semantic-success)]">
          {success}
        </div>
      )}

      <div className="flex items-center justify-between">
        <h3 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Scheduled Backups</h3>
        <Button size="sm" onClick={() => (showForm ? cancelForm() : startCreate())}>
          {showForm ? 'Cancel' : 'Add Schedule'}
        </Button>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="space-y-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
          <InputField
            label="Schedule name"
            placeholder="e.g. Daily Backup"
            value={formName}
            onChange={(e) => setFormName(e.target.value)}
            required
          />
          <InputField
            label="Cron expression"
            placeholder="0 2 * * *"
            value={formCron}
            onChange={(e) => setFormCron(e.target.value)}
            required
          />
          <CronHelp onSelect={(v) => setFormCron(v)} />
          <NativeSelect
            label="Timezone"
            value={formTimezone}
            onChange={(e) => setFormTimezone(e.target.value)}
          >
            {TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>{tz}</option>
            ))}
          </NativeSelect>
          <label className="flex items-center gap-2 text-sm text-[var(--body)]">
            <input
              type="checkbox"
              checked={formEnabled}
              onChange={(e) => setFormEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--hairline)] text-[var(--primary)]"
            />
            Enabled
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={cancelForm}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? <Spinner className="mr-1" /> : null}
              {editingId ? 'Save Changes' : 'Save Schedule'}
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-8 text-center text-[var(--muted)]">
          <Spinner className="mx-auto mb-2" />
          Loading schedules…
        </div>
      ) : schedules.length === 0 ? (
        <div className="rounded-[var(--rounded-lg)] border border-dashed border-[var(--hairline)] bg-[var(--canvas-soft)] p-8 text-center text-sm text-[var(--muted)]">
          No scheduled backups yet. Add one to run backups automatically.
        </div>
      ) : (
        <div className="space-y-3">
          {schedules.map((schedule) => {
            const recentExecs = executions[schedule.id] ?? [];
            const lastExec = recentExecs[0];
            return (
              <div
                key={schedule.id}
                className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">{schedule.name}</span>
                      {!schedule.isEnabled && (
                        <span className="rounded-full bg-[var(--surface-strong)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                          Disabled
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[var(--body)]">
                      <span>
                        Cron: <code className="rounded bg-[var(--canvas-soft)] px-1 py-0.5 text-xs font-mono text-[var(--ink)]">{schedule.cronExpression}</code>
                      </span>
                      <span>Timezone: {schedule.timezone}</span>
                      <span>Runs: {schedule.executionCount}</span>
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
                    {lastExec && (
                      <div className="mt-2 flex items-center gap-2">
                        <span className={
                          lastExec.status === 'completed'
                            ? 'inline-flex items-center rounded-full bg-[var(--semantic-success)]/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--semantic-success)]'
                            : lastExec.status === 'failed'
                            ? 'inline-flex items-center rounded-full bg-[var(--destructive)]/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--destructive)]'
                            : 'inline-flex items-center rounded-full bg-[var(--surface-strong)] px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--muted)]'
                        }>
                          {lastExec.status}
                        </span>
                        <span className="text-xs text-[var(--muted)]">
                          {formatDate(lastExec.startedAt)}
                        </span>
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
                      Run Now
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
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={!!confirmDeleteId}
        title="Delete Schedule"
        description="This schedule will be removed and no future backups will run. Existing backups are not affected."
        confirmLabel="Delete"
        onConfirm={() => confirmDeleteId && handleDelete(confirmDeleteId)}
        onCancel={() => setConfirmDeleteId(null)}
      />
    </div>
  );
}
