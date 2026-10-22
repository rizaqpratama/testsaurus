'use client';

import { useMemo } from 'react';
import type { JobPlanEnvEntry, TestDataProfileSummary } from '@/types';
import { buildTestDataProfileNameOptions } from '@/types';
import Input from '@/components/ui/Input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';

export const ENV_INPUT_CLASS =
  'h-9 w-full min-w-0 rounded-[var(--rounded-sm)] border border-[var(--hairline)] bg-[var(--surface-card)] px-2.5 py-1 font-mono text-[var(--code-size)] text-[var(--ink)] outline-none transition-colors focus-visible:border-[var(--hairline-strong)] focus-visible:ring-2 focus-visible:ring-[var(--hairline)]/70';


export function writeEnv(entries: JobPlanEnvEntry[], key: string, value: string) {
  const index = entries.findIndex((entry) => entry.key === key);
  if (index >= 0) {
    const next = [...entries];
    next[index] = { key, value };
    return next;
  }
  return [...entries, { key, value }];
}


interface TestDataEnvFieldProps {
  id?: string;
  value: string;
  profiles: TestDataProfileSummary[];
  loading: boolean;
  usePicker: boolean;
  manualEntry: boolean;
  repoName: string;
  branchRef: string;
  onChange: (value: string) => void;
  onManualEntryChange: (manual: boolean) => void;
  loadErrorMessage?: string | null;
}

export function TestDataEnvField({
  id,
  value,
  profiles,
  loading,
  usePicker,
  manualEntry,
  repoName,
  branchRef,
  onChange,
  onManualEntryChange,
  loadErrorMessage,
}: TestDataEnvFieldProps) {
  const profileNames = useMemo(
    () => buildTestDataProfileNameOptions(profiles, value),
    [profiles, value],
  );

  const showPicker = usePicker && !manualEntry;
  const loadFailed = Boolean(loadErrorMessage?.trim());
  const emptyProfileList = !loading && !loadFailed && profileNames.length === 0;
  const selectPlaceholder = loading
    ? 'Loading profiles…'
    : loadFailed
      ? 'Could not load test data profiles'
      : emptyProfileList
        ? `No tests/data/*.yml in ${repoName}@${branchRef}`
        : 'Select test data profile…';

  return (
    <div className="flex min-w-0 flex-col gap-1">
      {showPicker ? (
        <Select
          value={value || undefined}
          onValueChange={onChange}
          disabled={loading || emptyProfileList || loadFailed}
        >
          <SelectTrigger id={id} className={ENV_INPUT_CLASS} data-testid="execution-layout-test-data-select">
            <SelectValue placeholder={selectPlaceholder} />
          </SelectTrigger>
          <SelectContent position="popper" className="max-h-72 min-w-[var(--radix-select-trigger-width)]">
            <SelectGroup>
              {profileNames.map((name) => (
                <SelectItem key={name} value={name}>{name}</SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      ) : (
        <Input
          id={id}
          className={ENV_INPUT_CLASS}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="demo"
          data-testid="execution-layout-test-data-input"
        />
      )}
      {loadFailed ? (
        <p className="text-xs text-[var(--destructive)]" role="alert">
          {loadErrorMessage}
        </p>
      ) : null}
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
