'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  GithubDispatchSchedule,
  GithubDispatchScheduleExecution,
  GithubDispatchScheduleFrequency,
  GithubDispatchScheduleRecurrence,
  GithubDispatchScheduleWeekday,
  UpsertGithubDispatchSchedulePayload,
} from '@testsaurus/shared';
import {
  formatGithubDispatchScheduleLastFire,
  formatGithubDispatchScheduleRecurrence,
} from '@testsaurus/shared';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Spinner from '@/components/ui/Spinner';
import NativeSelect, {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import { testRunsApi } from '@/lib/api/test-runs';
import { ApiError } from '@/lib/api/client';
import { Scope } from '@/lib/scopes';
import { useHasScope } from '@/lib/useProjectScope';
import { ChevronDown, ChevronRight, Clock3 } from 'lucide-react';

const SCHEDULE_TIMEZONE = 'Asia/Jakarta';
const SCHEDULE_TIMEZONE_LABEL = 'GMT +7, Asia Jakarta';

const WEEKDAY_OPTIONS: { value: GithubDispatchScheduleWeekday; label: string }[] = [
  { value: 0, label: 'Sun' },
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
];

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'));
const MINUTE_STEP = 5;
const MINUTE_OPTIONS = Array.from({ length: 60 / MINUTE_STEP }, (_, index) =>
  String(index * MINUTE_STEP).padStart(2, '0'),
);

function parseTimeValue(time: string): { hour: string; minute: string } {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return { hour: '09', minute: '00' };
  return { hour: match[1], minute: match[2] };
}

function minuteOptionsForTime(time: string): string[] {
  const { minute } = parseTimeValue(time);
  if (MINUTE_OPTIONS.includes(minute)) return MINUTE_OPTIONS;
  return [...MINUTE_OPTIONS, minute].sort();
}

function combineTime(hour: string, minute: string): string {
  return `${hour}:${minute}`;
}

function formatDate(value: string | Date | null | undefined) {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

type RecurrenceForm = {
  frequency: GithubDispatchScheduleFrequency;
  weekday: GithubDispatchScheduleWeekday;
  weekdays: GithubDispatchScheduleWeekday[];
  time: string;
};

const DEFAULT_FORM: RecurrenceForm = {
  frequency: 'daily',
  weekday: 1,
  weekdays: [1, 3, 5],
  time: '09:00',
};

function recurrenceFromSchedule(schedule: GithubDispatchSchedule | null): RecurrenceForm {
  if (!schedule) return DEFAULT_FORM;
  return {
    frequency: schedule.recurrence.frequency,
    weekday: schedule.recurrence.weekday ?? 1,
    weekdays: schedule.recurrence.weekdays ?? [1, 3, 5],
    time: schedule.recurrence.time,
  };
}

function buildPayload(form: RecurrenceForm, isEnabled: boolean): UpsertGithubDispatchSchedulePayload {
  const recurrence: GithubDispatchScheduleRecurrence = {
    frequency: form.frequency,
    time: form.time,
    timezone: SCHEDULE_TIMEZONE,
  };
  if (form.frequency === 'weekly') {
    recurrence.weekday = form.weekday;
  }
  if (form.frequency === 'specific_days') {
    recurrence.weekdays = [...form.weekdays].sort((a, b) => a - b);
  }
  return { recurrence, isEnabled };
}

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

export function GithubDispatchScheduleChip({
  schedule,
  onClick,
}: {
  schedule: GithubDispatchSchedule;
  onClick: () => void;
}) {
  const label = formatGithubDispatchScheduleRecurrence(schedule.recurrence);
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-full border border-[var(--hairline)] bg-[var(--surface-400)] px-2.5 py-0.5 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
      data-testid="github-schedule-chip"
    >
      <Clock3 className="h-3.5 w-3.5" />
      {label} {SCHEDULE_TIMEZONE_LABEL}
      {!schedule.isEnabled ? ' · Paused' : ''}
    </button>
  );
}

export default function GithubDispatchSchedulePanel({
  testRunId,
  alwaysExpanded = false,
  expanded = true,
  onExpandedChange,
  onScheduleChange,
  onTriggerComplete,
}: {
  testRunId: number;
  /** When true, render as a full page section without the collapse toggle. */
  alwaysExpanded?: boolean;
  expanded?: boolean;
  onExpandedChange?: (open: boolean) => void;
  onScheduleChange?: (schedule: GithubDispatchSchedule | null) => void;
  onTriggerComplete?: (execution: GithubDispatchScheduleExecution) => void;
}) {
  const isOpen = alwaysExpanded || expanded;
  const canEdit = useHasScope(Scope.WRITE_TEST_RUNS);
  const [schedule, setSchedule] = useState<GithubDispatchSchedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [form, setForm] = useState<RecurrenceForm>(DEFAULT_FORM);
  const [formEnabled, setFormEnabled] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await testRunsApi.getGithubDispatchSchedule(testRunId);
      setSchedule(res.data);
      setForm(recurrenceFromSchedule(res.data));
      setFormEnabled(res.data.isEnabled);
      onScheduleChange?.(res.data);
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.status === 404) {
        setSchedule(null);
        onScheduleChange?.(null);
      } else {
        setError(caught instanceof Error ? caught.message : 'Failed to load schedule');
      }
    } finally {
      setLoading(false);
    }
  }, [onScheduleChange, testRunId]);

  useEffect(() => {
    void load();
  }, [load]);

  const summaryLabel = useMemo(() => {
    if (!schedule) return 'No schedule configured';
    return `${formatGithubDispatchScheduleRecurrence(schedule.recurrence)} · ${SCHEDULE_TIMEZONE_LABEL}`;
  }, [schedule]);

  async function handleSave() {
    if (!canEdit) return;
    setSaving(true);
    setError(null);
    try {
      const payload = buildPayload(form, formEnabled);
      const res = schedule
        ? await testRunsApi.updateGithubDispatchSchedule(testRunId, payload)
        : await testRunsApi.upsertGithubDispatchSchedule(testRunId, payload);
      setSchedule(res.data);
      setEditing(false);
      onScheduleChange?.(res.data);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to save schedule');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleEnabled(nextEnabled: boolean) {
    if (!canEdit || !schedule) return;
    setSaving(true);
    setError(null);
    try {
      const res = await testRunsApi.updateGithubDispatchSchedule(testRunId, { isEnabled: nextEnabled });
      setSchedule(res.data);
      setFormEnabled(res.data.isEnabled);
      onScheduleChange?.(res.data);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to update schedule');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!canEdit) return;
    setSaving(true);
    setError(null);
    try {
      await testRunsApi.deleteGithubDispatchSchedule(testRunId);
      setSchedule(null);
      setEditing(true);
      setForm(DEFAULT_FORM);
      setFormEnabled(true);
      onScheduleChange?.(null);
      setConfirmDelete(false);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to delete schedule');
    } finally {
      setSaving(false);
    }
  }

  async function handleTriggerNow() {
    if (!canEdit || !schedule) return;
    setTriggering(true);
    setError(null);
    try {
      const res = await testRunsApi.triggerGithubDispatchSchedule(testRunId);
      onTriggerComplete?.(res.data);
      await load();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to run schedule');
    } finally {
      setTriggering(false);
    }
  }

  function toggleWeekday(day: GithubDispatchScheduleWeekday) {
    setForm((current) => {
      const set = new Set(current.weekdays);
      if (set.has(day)) set.delete(day);
      else set.add(day);
      return { ...current, weekdays: [...set].sort((a, b) => a - b) as GithubDispatchScheduleWeekday[] };
    });
  }

  const showForm = !schedule || editing;
  const formTime = parseTimeValue(form.time);
  const minuteOptions = useMemo(() => minuteOptionsForTime(form.time), [form.time]);

  return (
    <>
      <section
        className="flex flex-col gap-3 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4"
        data-testid="github-dispatch-schedule-panel"
      >
        {alwaysExpanded ? (
          <div className="flex flex-col gap-1" data-testid="github-schedule-page-header">
            <h2 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Schedule CI</h2>
            <p className="text-sm text-[var(--muted-foreground)]">
              {schedule
                ? `${summaryLabel}${schedule.isEnabled && schedule.nextRunAt ? ` · Next ${formatDate(schedule.nextRunAt)}` : ''}`
                : 'Automatically trigger GitHub CI on a cadence using this run\'s latest automation configuration.'}
            </p>
          </div>
        ) : (
          <button
            type="button"
            className="flex w-full items-start justify-between gap-3 text-left"
            onClick={() => onExpandedChange?.(!expanded)}
            aria-expanded={expanded}
            data-testid="github-schedule-panel-toggle"
          >
            <div className="flex flex-col gap-1">
              <h2 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Schedule CI</h2>
              <p className="text-sm text-[var(--muted-foreground)]">
                {schedule
                  ? `${summaryLabel}${schedule.isEnabled && schedule.nextRunAt ? ` · Next ${formatDate(schedule.nextRunAt)}` : ''}`
                  : 'Automatically trigger GitHub CI on a cadence using this run\'s latest automation configuration.'}
              </p>
            </div>
            {expanded ? (
              <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
            ) : (
              <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
            )}
          </button>
        )}

        {isOpen && (
          <div className="flex flex-col gap-4 border-t border-[var(--hairline)] pt-4">
            {loading ? (
              <div className="flex min-h-20 items-center justify-center">
                <Spinner />
              </div>
            ) : (
              <>
                {error && (
                  <p className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]">
                    {error}
                  </p>
                )}

                {schedule && !showForm && (
                  <dl className="grid gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-[var(--muted-foreground)]">Recurrence</dt>
                      <dd className="text-[var(--foreground)]">{formatGithubDispatchScheduleRecurrence(schedule.recurrence)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--muted-foreground)]">Timezone</dt>
                      <dd className="text-[var(--foreground)]">{SCHEDULE_TIMEZONE_LABEL}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--muted-foreground)]">Next run</dt>
                      <dd className="text-[var(--foreground)]">{schedule.isEnabled ? formatDate(schedule.nextRunAt) : 'Paused'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--muted-foreground)]">Last fire</dt>
                      <dd className="text-[var(--foreground)]">{formatGithubDispatchScheduleLastFire(schedule.lastExecution)}</dd>
                    </div>
                  </dl>
                )}

                {showForm && canEdit && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <LabeledField id="schedule-frequency" label="Frequency">
                      <NativeSelect
                        id="schedule-frequency"
                        value={form.frequency}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            frequency: event.target.value as GithubDispatchScheduleFrequency,
                          }))
                        }
                      >
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="specific_days">Specific days</option>
                      </NativeSelect>
                    </LabeledField>

                    {form.frequency === 'weekly' && (
                      <LabeledField id="schedule-weekday" label="Day">
                        <NativeSelect
                          id="schedule-weekday"
                          value={String(form.weekday)}
                          onChange={(event) =>
                            setForm((current) => ({
                              ...current,
                              weekday: Number(event.target.value) as GithubDispatchScheduleWeekday,
                            }))
                          }
                        >
                          {WEEKDAY_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </NativeSelect>
                      </LabeledField>
                    )}

                    {form.frequency === 'specific_days' && (
                      <div className="sm:col-span-2">
                        <span className="text-[var(--title-sm)] font-medium text-[var(--ink)]">Days</span>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {WEEKDAY_OPTIONS.map((option) => {
                            const selected = form.weekdays.includes(option.value);
                            return (
                              <button
                                key={option.value}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => toggleWeekday(option.value)}
                                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                                  selected
                                    ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]'
                                    : 'border-[var(--hairline)] bg-[var(--canvas-soft)] text-[var(--muted-foreground)]'
                                }`}
                              >
                                {option.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="sm:col-span-2">
                      <LabeledField id="schedule-time-hour" label={`Time (${SCHEDULE_TIMEZONE_LABEL})`}>
                        <div className="flex items-center gap-2">
                          <Select
                            value={formTime.hour}
                            onValueChange={(hour) =>
                              setForm((current) => ({
                                ...current,
                                time: combineTime(hour, parseTimeValue(current.time).minute),
                              }))
                            }
                          >
                            <SelectTrigger id="schedule-time-hour" className="w-[5.5rem]" aria-label="Hour">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent position="popper" className="max-h-60">
                              <SelectGroup>
                                {HOUR_OPTIONS.map((hour) => (
                                  <SelectItem key={hour} value={hour}>
                                    {hour}
                                  </SelectItem>
                                ))}
                              </SelectGroup>
                            </SelectContent>
                          </Select>
                          <span aria-hidden className="text-sm text-[var(--muted-foreground)]">:</span>
                          <Select
                            value={formTime.minute}
                            onValueChange={(minute) =>
                              setForm((current) => ({
                                ...current,
                                time: combineTime(parseTimeValue(current.time).hour, minute),
                              }))
                            }
                          >
                            <SelectTrigger id="schedule-time-minute" className="w-[5.5rem]" aria-label="Minute">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent position="popper" className="max-h-60">
                              <SelectGroup>
                                {minuteOptions.map((minute) => (
                                  <SelectItem key={minute} value={minute}>
                                    {minute}
                                  </SelectItem>
                                ))}
                              </SelectGroup>
                            </SelectContent>
                          </Select>
                        </div>
                        <p className="text-xs text-[var(--muted-foreground)]">Minutes in 5-minute steps.</p>
                      </LabeledField>
                    </div>

                    <label className="flex items-center gap-2 text-sm text-[var(--foreground)] sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={formEnabled}
                        onChange={(event) => setFormEnabled(event.target.checked)}
                      />
                      Enable schedule
                    </label>
                  </div>
                )}

                {canEdit && (
                  <div className="flex flex-wrap items-center gap-2">
                    {showForm ? (
                      <>
                        <Button type="button" size="xs" onClick={() => void handleSave()} disabled={saving}>
                          {saving ? 'Saving…' : schedule ? 'Save changes' : 'Create schedule'}
                        </Button>
                        {schedule && (
                          <Button
                            type="button"
                            size="xs"
                            variant="secondary"
                            onClick={() => {
                              setEditing(false);
                              setForm(recurrenceFromSchedule(schedule));
                              setFormEnabled(schedule.isEnabled);
                            }}
                          >
                            Cancel
                          </Button>
                        )}
                      </>
                    ) : (
                      <>
                        <Button type="button" size="xs" variant="secondary" onClick={() => setEditing(true)}>
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="secondary"
                          onClick={() => void handleToggleEnabled(!schedule!.isEnabled)}
                          disabled={saving}
                        >
                          {schedule!.isEnabled ? 'Pause' : 'Resume'}
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="secondary"
                          onClick={() => void handleTriggerNow()}
                          disabled={triggering || !schedule!.isEnabled}
                        >
                          {triggering ? 'Running…' : 'Run now'}
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="destructive"
                          onClick={() => setConfirmDelete(true)}
                        >
                          Delete
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete schedule?"
        description="This test run will stop dispatching GitHub CI on a cadence. Manual Trigger GitHub Build remains available."
        confirmLabel="Delete schedule"
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
