'use client';

import { useEffect, useState } from 'react';
import type { ErrorRateBuildExclusion, ErrorRateContributor } from '@testsaurus/shared';
import { projectsApi } from '@/lib/api/projects';
import { useAppStore } from '@/store';
import Button from '@/components/ui/Button';
import NativeSelect from '@/components/ui/Select';
import { Input } from '@/components/ui/Input';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/Field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { DataTable } from '../views/NumericViews';

export default function BuildExclusionsPanel({ projectId, testRunId, builds }: {
  projectId: number; testRunId?: number; builds: ErrorRateContributor[];
}) {
  const admin = useAppStore((state) => state.currentUser?.isSuperAdmin ?? false);
  const [events, setEvents] = useState<ErrorRateBuildExclusion[] | null>(null);
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setEvents(null); setError('');
    projectsApi.getErrorRateExclusions(projectId, testRunId, controller.signal)
      .then(({ data }) => { if (active) setEvents(data); })
      .catch(() => { if (active) setError('Unable to load build exclusion policy.'); });
    return () => { active = false; controller.abort(); };
  }, [projectId, testRunId, retry]);
  const excluded = events?.filter((event) => event.excluded) ?? [];
  const options = new Map(builds.map((build) => [build.executionId, { index: build.executionIndex, name: build.testRunName }]));
  for (const event of excluded) options.set(event.executionId, { index: event.executionIndex, name: event.testRunName });
  const restoring = excluded.some((event) => String(event.executionId) === target);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!admin || !target || !reason.trim() || !events || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { data } = await projectsApi.updateErrorRateExclusion(projectId, Number(target), !restoring, reason.trim());
      setEvents((current) => [...(current ?? []).filter((item) => item.executionId !== data.executionId), data]);
      setTarget(''); setReason('');
      setNotice('Saved. This policy applies to the next daily calculation. This saved calculation is unchanged.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save build exclusion.');
    } finally { setBusy(false); }
  }
  return <section aria-label="Build exclusion policy" className="flex flex-col gap-4 border-t border-[var(--border)] pt-5">
    <div className="flex flex-col gap-1">
      <h3 className="text-base font-semibold">Build exclusion policy</h3>
      <p className="text-sm text-[var(--muted-foreground)]">Excluded builds contribute no results to new calculations. The next eligible build can fill the slot. Saved historical rates remain unchanged.</p>
    </div>
    {error && <Alert variant="destructive"><AlertDescription>{error} {!events && <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>Retry exclusions</Button>}</AlertDescription></Alert>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {!events && !error ? <p role="status">Loading exclusion policy…</p> : events && <>
      {excluded.length ? <DataTable headers={['Test run', 'Excluded build', 'Reason', 'Changed by', 'Changed (UTC)']} rows={excluded.map((event) => ({ key: event.executionId, cells: [
        event.testRunName, `Build #${event.executionIndex} · Excluded`, event.reason, event.actorName,
        new Date(event.changedAt).toISOString().replace('T', ' ').slice(0, 16),
      ] }))} /> : <p className="text-sm text-[var(--muted-foreground)]">No builds are currently excluded.</p>}
      {admin ? <form onSubmit={save} className="flex max-w-lg flex-col gap-3">
        <FieldGroup>
          <Field><FieldLabel htmlFor="exclusion-build">Build to exclude or restore</FieldLabel>
            <NativeSelect id="exclusion-build" value={target} disabled={busy} onChange={(event) => setTarget(event.target.value)}>
              <option value="">Choose a build</option>
              {[...options].map(([id, build]) => <option key={id} value={id}>{build.name} · Build #{build.index}{excluded.some((event) => event.executionId === id) ? ' · Excluded — restore' : ' · Exclude'}</option>)}
            </NativeSelect>
          </Field>
          <Field><FieldLabel htmlFor="exclusion-reason">Reason</FieldLabel><Input id="exclusion-reason" value={reason} maxLength={1000} required disabled={busy} onChange={(event) => setReason(event.target.value)} /></Field>
        </FieldGroup>
        <p className="text-xs text-[var(--muted-foreground)]">Choose from this page’s builds or the excluded builds above. Every change records your identity and reason. Exclusions from all project runs are listed, including runs with no remaining contributors.</p>
        <div><Button type="submit" variant={restoring ? 'outline' : 'destructive'} disabled={busy || !target || !reason.trim()}>{busy ? 'Saving…' : restoring ? 'Restore build' : 'Exclude build'}</Button></div>
      </form> : <p className="text-xs text-[var(--muted-foreground)]">Only Super Admins can exclude or restore builds.</p>}
    </>}
  </section>;
}
