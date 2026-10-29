'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Tooltip } from 'radix-ui';
import Link from 'next/link';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { Star } from 'lucide-react';
import { cn } from '@/lib/cn';
import { projectsApi } from '@/lib/api/projects';
import { Scope } from '@/lib/scopes';
import { useHasScope } from '@/lib/useProjectScope';

export default function TestRunMeasurement({ projectId, runId }: { projectId: number; runId: number }) {
  const canWrite = useHasScope(Scope.WRITE_TEST_RUNS);
  const id = useId();
  const [measured, setMeasured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [retry, setRetry] = useState(0);
  const pending = useRef(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const helpRef = useRef<HTMLDivElement>(null);
  const [confirmChecked, setConfirmChecked] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setMeasured(null);
    setError(null);
    projectsApi.getAutomationReportingRuns(projectId).then((response) => {
      if (active) setMeasured(response.data.some((run) => run.id === runId));
    }).catch(() => {
      if (active) setError('Unable to load measurement state.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [projectId, runId, retry]);

  async function toggle(checked: boolean) {
    if (!canWrite || measured === null || pending.current) return;
    pending.current = true;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const response = await projectsApi.updateAutomationReportingRuns(projectId, checked ? [runId] : [], checked ? [] : [runId]);
      setMeasured(response.data.some((run) => run.id === runId));
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save measurement state.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="flex shrink-0 flex-col items-start gap-2">
      <Tooltip.Provider delayDuration={200}>
        <Tooltip.Root open={helpOpen} onOpenChange={setHelpOpen}>
          <Tooltip.Trigger asChild>
            <div tabIndex={0} aria-label="Measurement information"
              onBlur={(event) => {
                // Keep the hover information open when tabbing to its settings link.
                if (helpRef.current?.contains(event.relatedTarget as Node | null)) event.preventDefault();
              }} className="w-fit rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]">
              <button type="button" aria-label="Is measured" aria-pressed={measured ?? false}
                aria-busy={loading || saving} aria-describedby={`${id}-help`}
                disabled={!canWrite || loading || saving || measured === null}
                onClick={() => {
                  if (!canWrite || measured === null || pending.current || confirmChecked !== null) return;
                  setConfirmChecked(!measured);
                }}
                className={cn(
                  'inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:cursor-default disabled:opacity-50',
                  measured ? 'text-[var(--primary)]' : 'text-[var(--muted-foreground)] hover:text-[var(--primary)]',
                )}>
                <Star aria-hidden="true" className="size-6" fill={measured ? 'currentColor' : 'none'} />
                <span className="whitespace-nowrap text-xs font-normal text-[var(--muted-foreground)]">Is measured</span>
              </button>
            </div>
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content ref={helpRef}
              onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHelpOpen(false); }}
              side="bottom" align="start" sideOffset={8}
              className="max-w-[min(20rem,calc(100vw-2rem))] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--popover)] p-3 text-sm text-[var(--popover-foreground)]">
              Include this automated run in project measurement across all builds.{' '}
              <Link href={`/projects/${projectId}/settings/automation-reporting`} className="whitespace-nowrap text-[var(--primary)] underline underline-offset-4">Test Runs Measurement</Link>.
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>
      </Tooltip.Provider>
      <span id={`${id}-help`} className="sr-only">Include this run in project measurement. The dashboard recalculates daily at 00:10 UTC.</span>
      <p role="status" className="sr-only">{loading ? 'Loading measurement…' : saving ? 'Saving measurement…' : saved ? 'Saved. Dashboard refresh pending.' : !canWrite ? 'Read-only measurement setting.' : ''}</p>
      {error && <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]">
        {error}
        {measured === null && !loading && <Button variant="outline" onClick={() => setRetry((value) => value + 1)}>Retry</Button>}
      </div>}
      <ConfirmDialog
        open={confirmChecked !== null}
        title={confirmChecked ? 'Include this run in measurement?' : 'Remove this run from measurement?'}
        description={confirmChecked
          ? 'This automated run will count toward project measurement. The dashboard recalculates daily at 00:10 UTC.'
          : 'This automated run will stop counting toward project measurement. The dashboard recalculates daily at 00:10 UTC.'}
        confirmLabel={confirmChecked ? 'Include' : 'Remove'}
        confirmVariant={confirmChecked ? 'default' : 'destructive'}
        loading={saving}
        loadingLabel="Saving..."
        onConfirm={() => {
          const checked = confirmChecked;
          if (checked === null) return;
          setConfirmChecked(null);
          void toggle(checked);
        }}
        onCancel={() => { if (!saving) setConfirmChecked(null); }}
      />
    </div>
  );
}
