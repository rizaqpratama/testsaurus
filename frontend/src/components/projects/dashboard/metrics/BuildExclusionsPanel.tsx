'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { ErrorRateBuildExclusion, ErrorRateContributor } from '@testsaurus/shared';
import { projectsApi } from '@/lib/api/projects';
import { useAppStore } from '@/store';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/textarea';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/Field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { DataTable } from '../views/NumericViews';

interface Controls {
  canManage: boolean;
  renderBuildAction: (build: ErrorRateContributor) => ReactNode;
}
type Target = Pick<ErrorRateContributor, 'executionId' | 'executionIndex' | 'testRunName'> & { excluded: boolean };

export default function BuildExclusionsPanel({ projectId, children }: {
  projectId: number;
  children?: (controls: Controls) => ReactNode;
}) {
  const admin = useAppStore((state) => state.currentUser?.isSuperAdmin ?? false);
  const [events, setEvents] = useState<ErrorRateBuildExclusion[] | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setEvents(null); setLoadError('');
    projectsApi.getErrorRateExclusions(projectId, undefined, controller.signal)
      .then(({ data }) => { if (active) setEvents(data); })
      .catch(() => { if (active) setLoadError('Unable to load build exclusions.'); });
    return () => { active = false; controller.abort(); };
  }, [projectId, retry]);
  const excluded = events?.filter((event) => event.excluded) ?? [];
  function choose(build: Target) {
    setTarget(build); setReason(''); setSaveError('');
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!admin || !target || !reason.trim() || !events || busy) return;
    setBusy(true); setSaveError(''); setNotice('');
    try {
      const { data } = await projectsApi.updateErrorRateExclusion(projectId, target.executionId, !target.excluded, reason.trim());
      setEvents((current) => [...(current ?? []).filter((item) => item.executionId !== data.executionId), data]);
      setTarget(null); setReason('');
      setNotice(`${target.testRunName} · Build #${target.executionIndex} ${target.excluded ? 'restored' : 'excluded'} for future calculations. This saved calculation is unchanged.`);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Unable to save build exclusion.');
    } finally { setBusy(false); }
  }
  const controls: Controls = {
    canManage: admin,
    renderBuildAction: (build) => {
      if (!admin) return null;
      const isExcluded = excluded.some((item) => item.executionId === build.executionId);
      return <Button variant="outline" size="sm" disabled={!events || busy} aria-label={`${isExcluded ? 'Restore' : 'Exclude'} ${build.testRunName} build #${build.executionIndex}`} onClick={() => choose({ ...build, excluded: isExcluded })}>{isExcluded ? 'Restore' : 'Exclude'}</Button>;
    },
  };
  return <>
    {children?.(controls)}
    <section aria-label="Current build exclusions" className="flex flex-col gap-4 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-5">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">Current build exclusions{events ? ` (${excluded.length})` : ''}</h2>
          <p className="text-sm text-[var(--muted-foreground)]">Exclusion changes take effect in the next daily calculation. They do not change the saved rates above.</p>
        </div>
      </header>
      {loadError && <Alert variant="destructive"><AlertDescription>{loadError} <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>Retry exclusions</Button></AlertDescription></Alert>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {!events && !loadError ? <p role="status">Loading excluded builds…</p> : events && <>
        {excluded.length ? <DataTable headers={['Test run / build', 'Reason', 'Excluded by', 'Excluded at (UTC)', ...(admin ? ['Action'] : [])]} rows={excluded.map((item) => ({ key: item.executionId, cells: [
          <div key="name" className="flex flex-col gap-1"><span className="font-medium">{item.testRunName}</span><span className="text-xs text-[var(--muted-foreground)]">Build #{item.executionIndex}</span></div>,
          item.reason, item.actorName, new Date(item.changedAt).toISOString().replace('T', ' ').slice(0, 16),
          ...(admin ? [<Button key="restore" variant="outline" size="sm" disabled={busy} aria-label={`Restore ${item.testRunName} build #${item.executionIndex}`} onClick={() => choose({ ...item, excluded: true })}>Restore</Button>] : []),
        ] }))} /> : <p className="text-sm text-[var(--muted-foreground)]">No builds are currently excluded from future calculations.</p>}
        <p className="text-xs text-[var(--muted-foreground)]">{admin ? 'To exclude a build, expand its test run above and choose Exclude beside the build.' : 'Only Super Admins can exclude or restore builds.'}</p>
      </>}
    </section>
    {admin && <Modal open={target !== null} title={target?.excluded ? 'Restore build for future calculations?' : 'Exclude build from future calculations?'} onClose={() => { if (!busy) setTarget(null); }} size="sm">
      {target && <form onSubmit={save} className="flex flex-col gap-5">
        <div className="flex flex-col gap-1"><p className="font-medium">{target.testRunName}</p><p className="text-sm text-[var(--muted-foreground)]">Build #{target.executionIndex}</p></div>
        <p className="text-sm">{target.excluded ? 'This build will become eligible for the next daily calculation.' : 'All results from this build will be excluded from new calculations. The next eligible build can fill its slot.'} Saved historical rates stay unchanged.</p>
        <FieldGroup><Field><FieldLabel htmlFor="exclusion-reason">{target.excluded ? 'Reason for restoring' : 'Reason for exclusion'}</FieldLabel><Textarea id="exclusion-reason" value={reason} maxLength={1000} required disabled={busy} onChange={(event) => setReason(event.target.value)} placeholder={target.excluded ? 'e.g. Environment issue resolved' : 'e.g. Test environment outage'} /><FieldDescription>Your name, reason, and time of change will be recorded.</FieldDescription></Field></FieldGroup>
        {saveError && <Alert variant="destructive"><AlertDescription>{saveError}</AlertDescription></Alert>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setTarget(null)}>Cancel</Button><Button type="submit" variant={target.excluded ? 'cta' : 'destructive'} disabled={busy || !reason.trim()}>{busy ? 'Saving…' : target.excluded ? 'Restore build' : 'Exclude build'}</Button></div>
      </form>}
    </Modal>}
  </>;
}
