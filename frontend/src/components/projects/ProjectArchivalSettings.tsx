'use client';

import { useEffect, useMemo, useState } from 'react';
import type {
  ArchivalNameMode,
  ArchivalStatusMode,
  TestRunArchivalExecution,
  TestRunArchivalPolicy,
  TestRunExecutionMode,
  TestRunStatus,
} from '@/types';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import CronHelp from '@/components/scheduler/CronHelp';
import Spinner from '@/components/ui/Spinner';
import { testRunArchivalPoliciesApi } from '@/lib/api/test-run-archival-policies';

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

const STATUS_OPTIONS: TestRunStatus[] = [
  'not_started',
  'in_progress',
  'completed',
  'created',
  'pending',
  'running',
  'ingesting',
  'partial',
  'timed_out',
  'failed',
];

function formatDate(value: string | Date | null | undefined) {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString();
}

function humanizeStatus(status: TestRunStatus) {
  return status
    .split('_')
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(' ');
}

function criteriaSummary(policy: TestRunArchivalPolicy) {
  const lines = [`Older than ${policy.olderThanDays} days`];
  if (policy.statusMode && policy.statuses.length > 0) {
    lines.push(`Status ${policy.statusMode}: ${policy.statuses.join(', ')}`);
  }
  if (policy.nameMode && policy.namePattern) {
    lines.push(`Name ${policy.nameMode}: ${policy.namePattern}`);
  }
  if (policy.executionMode) {
    lines.push(`Execution mode: ${policy.executionMode}`);
  }
  return lines;
}

function lastExecutionWithFallback(
  policy: TestRunArchivalPolicy,
  executionMap: Record<string, TestRunArchivalExecution[]>,
) {
  return executionMap[policy.id]?.[0] ?? policy.lastExecution ?? null;
}

type FormState = {
  name: string;
  cronExpression: string;
  timezone: string;
  isEnabled: boolean;
  olderThanDays: string;
  statusMode: ArchivalStatusMode | '';
  statuses: TestRunStatus[];
  nameMode: ArchivalNameMode | '';
  namePattern: string;
  executionMode: TestRunExecutionMode | '';
};

const EMPTY_FORM: FormState = {
  name: '',
  cronExpression: '',
  timezone: 'UTC',
  isEnabled: true,
  olderThanDays: '30',
  statusMode: '',
  statuses: [],
  nameMode: '',
  namePattern: '',
  executionMode: '',
};

function LabeledField({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[var(--title-sm)] font-medium leading-[1.4] text-[var(--ink)]">
        {label}
      </label>
      {children}
    </div>
  );
}

export default function ProjectArchivalSettings({ projectId }: { projectId: number }) {
  const [policies, setPolicies] = useState<TestRunArchivalPolicy[]>([]);
  const [executionMap, setExecutionMap] = useState<Record<string, TestRunArchivalExecution[]>>({});
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [triggeringId, setTriggeringId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const response = await testRunArchivalPoliciesApi.list(projectId);
      const nextPolicies = response.data;
      setPolicies(nextPolicies);

      const nextExecutionMap: Record<string, TestRunArchivalExecution[]> = {};
      await Promise.all(
        nextPolicies.map(async (policy) => {
          try {
            const executions = await testRunArchivalPoliciesApi.executions(projectId, policy.id);
            nextExecutionMap[policy.id] = executions.data;
          } catch {
            nextExecutionMap[policy.id] = [];
          }
        }),
      );
      setExecutionMap(nextExecutionMap);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load archival policies.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [projectId]);

  const canSave = useMemo(() => {
    return form.name.trim() && form.cronExpression.trim() && Number(form.olderThanDays) > 0;
  }, [form]);

  function updateForm<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(false);
  }

  function startCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  function startEdit(policy: TestRunArchivalPolicy) {
    setEditingId(policy.id);
    setForm({
      name: policy.name,
      cronExpression: policy.cronExpression,
      timezone: policy.timezone,
      isEnabled: policy.isEnabled,
      olderThanDays: String(policy.olderThanDays),
      statusMode: policy.statusMode ?? '',
      statuses: policy.statuses ?? [],
      nameMode: policy.nameMode ?? '',
      namePattern: policy.namePattern ?? '',
      executionMode: policy.executionMode ?? '',
    });
    setShowForm(true);
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    if (!canSave) return;

    const payload = {
      name: form.name.trim(),
      cronExpression: form.cronExpression.trim(),
      timezone: form.timezone,
      isEnabled: form.isEnabled,
      olderThanDays: Number(form.olderThanDays),
      statusMode: form.statusMode || null,
      statuses: form.statusMode ? form.statuses : [],
      nameMode: form.nameMode || null,
      namePattern: form.nameMode ? form.namePattern.trim() : null,
      executionMode: form.executionMode || null,
    };

    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      if (editingId) {
        await testRunArchivalPoliciesApi.update(projectId, editingId, payload);
        setSuccess('Archival policy updated.');
      } else {
        await testRunArchivalPoliciesApi.create(projectId, payload);
        setSuccess('Archival policy created.');
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save archival policy.');
    } finally {
      setSaving(false);
    }
  }

  async function handleTrigger(id: string) {
    setTriggeringId(id);
    setError(null);
    setSuccess(null);
    try {
      await testRunArchivalPoliciesApi.trigger(projectId, id);
      setSuccess('Archival policy triggered.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to trigger archival policy.');
    } finally {
      setTriggeringId(null);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    setError(null);
    setSuccess(null);
    try {
      await testRunArchivalPoliciesApi.remove(projectId, id);
      setSuccess('Archival policy deleted.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete archival policy.');
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  }

  function toggleStatus(status: TestRunStatus) {
    setForm((current) => ({
      ...current,
      statuses: current.statuses.includes(status)
        ? current.statuses.filter((entry) => entry !== status)
        : [...current.statuses, status],
    }));
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-[var(--rounded-md)] border border-[var(--destructive)]/20 bg-[var(--destructive)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--destructive)]">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-[var(--rounded-md)] border border-[var(--semantic-success)]/20 bg-[var(--semantic-success)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--semantic-success)]">
          {success}
        </div>
      )}

      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="text-[var(--title-md)] font-semibold text-[var(--ink)]">Archival Policies</h3>
          <p className="mt-1 text-[var(--body-md)] text-[var(--muted)]">
            Hard-delete old test runs on a cron schedule using project-specific filters.
          </p>
        </div>
        <Button size="sm" onClick={() => (showForm ? resetForm() : startCreate())}>
          {showForm ? 'Cancel' : 'Add Policy'}
        </Button>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="space-y-5 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-5">
          <div className="grid gap-4 md:grid-cols-2">
            <LabeledField id="policy-name" label="Policy name">
              <input
                id="policy-name"
                value={form.name}
                onChange={(event) => updateForm('name', event.target.value)}
                className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 text-[var(--body-md)] text-[var(--ink)] outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30"
              />
            </LabeledField>
            <LabeledField id="cron-expression" label="Cron expression">
              <input
                id="cron-expression"
                value={form.cronExpression}
                onChange={(event) => updateForm('cronExpression', event.target.value)}
                className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 text-[var(--body-md)] text-[var(--ink)] outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30"
              />
            </LabeledField>
            <LabeledField id="timezone" label="Timezone">
              <select
                id="timezone"
                value={form.timezone}
                onChange={(event) => updateForm('timezone', event.target.value)}
                className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 text-[var(--body-md)] text-[var(--ink)] outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30"
              >
                {TIMEZONES.map((timezone) => (
                  <option key={timezone} value={timezone}>
                    {timezone}
                  </option>
                ))}
              </select>
            </LabeledField>
            <LabeledField id="older-than-days" label="Older than days">
              <input
                id="older-than-days"
                type="number"
                min={1}
                value={form.olderThanDays}
                onChange={(event) => updateForm('olderThanDays', event.target.value)}
                className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 text-[var(--body-md)] text-[var(--ink)] outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30"
              />
            </LabeledField>
            <LabeledField id="status-filter" label="Status filter">
              <select
                id="status-filter"
                value={form.statusMode}
                onChange={(event) => updateForm('statusMode', event.target.value as ArchivalStatusMode | '')}
                className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 text-[var(--body-md)] text-[var(--ink)] outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30"
              >
                <option value="">Any status</option>
                <option value="in">Status in</option>
                <option value="not_in">Status not in</option>
              </select>
            </LabeledField>
            <LabeledField id="name-filter" label="Name filter">
              <select
                id="name-filter"
                value={form.nameMode}
                onChange={(event) => updateForm('nameMode', event.target.value as ArchivalNameMode | '')}
                className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 text-[var(--body-md)] text-[var(--ink)] outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30"
              >
                <option value="">Any name</option>
                <option value="matches">Name matches</option>
                <option value="not_matches">Name not matches</option>
              </select>
            </LabeledField>
            <LabeledField id="name-pattern" label="Name pattern">
              <input
                id="name-pattern"
                value={form.namePattern}
                onChange={(event) => updateForm('namePattern', event.target.value)}
                className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 text-[var(--body-md)] text-[var(--ink)] outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30"
              />
            </LabeledField>
            <LabeledField id="execution-mode" label="Execution mode">
              <select
                id="execution-mode"
                value={form.executionMode}
                onChange={(event) => updateForm('executionMode', event.target.value as TestRunExecutionMode | '')}
                className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 text-[var(--body-md)] text-[var(--ink)] outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30"
              >
                <option value="">Any</option>
                <option value="manual">Manual</option>
                <option value="automated">Automated</option>
              </select>
            </LabeledField>
          </div>

          <div className="space-y-2">
            <span className="text-[var(--title-sm)] font-medium leading-[1.4] text-[var(--ink)]">Statuses</span>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {STATUS_OPTIONS.map((status) => (
                <label
                  key={status}
                  className="flex items-center gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2 text-[var(--body-sm)] text-[var(--body)]"
                >
                  <input
                    type="checkbox"
                    checked={form.statuses.includes(status)}
                    onChange={() => toggleStatus(status)}
                  />
                  <span>{humanizeStatus(status)}</span>
                </label>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-[var(--body-sm)] text-[var(--body)]">
            <input
              type="checkbox"
              checked={form.isEnabled}
              onChange={(event) => updateForm('isEnabled', event.target.checked)}
            />
            Enabled
          </label>

          <CronHelp onSelect={(value) => updateForm('cronExpression', value)} />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={resetForm}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!canSave || saving}>
              {saving ? <Spinner className="mr-1" /> : null}
              Save Policy
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-8 text-center text-[var(--muted)]">
          <Spinner className="mx-auto mb-2" />
          Loading archival policies...
        </div>
      ) : policies.length === 0 ? (
        <div className="rounded-[var(--rounded-lg)] border border-dashed border-[var(--hairline)] bg-[var(--canvas-soft)] p-8 text-center text-[var(--body-sm)] text-[var(--muted)]">
          No archival policies yet. Add one to clean up old test runs automatically.
        </div>
      ) : (
        <div className="space-y-4">
          {policies.map((policy) => {
            const lastExecution = lastExecutionWithFallback(policy, executionMap);
            const result = lastExecution?.result;

            return (
              <article
                key={policy.id}
                className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-5"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-[var(--title-md)] font-semibold text-[var(--ink)]">{policy.name}</h4>
                        {!policy.isEnabled && (
                          <span className="rounded-full bg-[var(--surface-strong)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                            Disabled
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[var(--body-sm)] text-[var(--body)]">
                        <span>
                          Cron: <code className="rounded bg-[var(--canvas-soft)] px-1 py-0.5 text-xs text-[var(--ink)]">{policy.cronExpression}</code>
                        </span>
                        <span>Timezone: {policy.timezone}</span>
                        <span>Runs: {policy.executionCount}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
                        <span>Last run: {formatDate(policy.lastRunAt)}</span>
                        <span>Next run: {formatDate(policy.nextRunAt)}</span>
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      {criteriaSummary(policy).map((line) => (
                        <div
                          key={line}
                          className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-[var(--body-sm)] text-[var(--body)]"
                        >
                          {line}
                        </div>
                      ))}
                    </div>

                    {policy.lastErrorMessage && (
                      <div className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--destructive)]">
                        Last error: {policy.lastErrorMessage}
                      </div>
                    )}

                    {lastExecution && (
                      <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={
                              lastExecution.status === 'completed'
                                ? 'inline-flex items-center rounded-full bg-[var(--semantic-success)]/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--semantic-success)]'
                                : lastExecution.status === 'failed'
                                  ? 'inline-flex items-center rounded-full bg-[var(--destructive)]/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--destructive)]'
                                  : 'inline-flex items-center rounded-full bg-[var(--surface-strong)] px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--muted)]'
                            }
                          >
                            {lastExecution.status}
                          </span>
                          <span className="text-xs text-[var(--muted)]">{formatDate(lastExecution.startedAt)}</span>
                        </div>
                        {result && (
                          <p className="mt-2 text-[var(--body-sm)] text-[var(--body)]">
                            Deleted {result.deletedCount} of {result.matchedCount} matched
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button size="xs" variant="outline" onClick={() => startEdit(policy)}>
                      Edit
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => handleTrigger(policy.id)}
                      disabled={triggeringId === policy.id}
                    >
                      {triggeringId === policy.id ? <Spinner className="mr-1" /> : null}
                      Run Now
                    </Button>
                    <Button
                      size="xs"
                      variant="destructive"
                      onClick={() => setConfirmDeleteId(policy.id)}
                      disabled={deletingId === policy.id}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={!!confirmDeleteId}
        title="Delete Policy"
        description="This policy, its schedule, and its execution history will be removed."
        confirmLabel="Delete"
        confirmVariant="destructive"
        loading={deletingId !== null}
        onCancel={() => {
          if (deletingId === null) {
            setConfirmDeleteId(null);
          }
        }}
        onConfirm={() => {
          if (confirmDeleteId) {
            void handleDelete(confirmDeleteId);
          }
        }}
      />
    </div>
  );
}
