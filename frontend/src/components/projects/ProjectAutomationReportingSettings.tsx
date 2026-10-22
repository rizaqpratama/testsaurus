'use client';

import { useEffect, useState } from 'react';
import type { AutomationReportingTestRun, TestRun } from '@/types';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import { projectsApi } from '@/lib/api/projects';
import { Scope } from '@/lib/scopes';
import { useHasScope } from '@/lib/useProjectScope';
import { testRunsApi } from '@/lib/api/test-runs';

export default function ProjectAutomationReportingSettings({ projectId }: { projectId: number }) {
  const canWrite = useHasScope(Scope.WRITE_TEST_RUNS);
  const [baselineIds, setBaselineIds] = useState<number[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [selected, setSelected] = useState<AutomationReportingTestRun[]>([]);
  const [candidates, setCandidates] = useState<TestRun[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const selectedIds = new Set(selected.map((run) => run.id));

  async function load() {
    setLoading(true);
    setLoadError(false);
    setMessage(null);
    try {
      const [selectionResponse, runResponse] = await Promise.all([
        projectsApi.getAutomationReportingRuns(projectId),
        testRunsApi.list(projectId, { executionMode: 'automated', limit: 50, q: query || undefined }),
      ]);
      setSelected(selectionResponse.data);
      setBaselineIds(selectionResponse.data.map((run) => run.id));
      setCandidates(runResponse.data);
    } catch {
      setLoadError(true);
      setMessage('Unable to load Test Runs Measurement settings.');
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, [projectId]);

  async function search(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setMessage(null);
    try {
      const response = await testRunsApi.list(projectId, { executionMode: 'automated', limit: 50, q: query || undefined });
      setCandidates(response.data);
    } catch {
      setMessage('Unable to search automated test runs.');
    }
  }
  function add(run: TestRun) {
    if (selectedIds.has(run.id) || selected.length >= 50) return;
    setSelected((current) => [...current, { id: run.id, name: run.name, branch: run.branch ?? null, status: run.status }]);
    setMessage(null);
  }
  function remove(id: number) { setSelected((current) => current.filter((run) => run.id !== id)); setMessage(null); }
  async function save() {
    if (!canWrite || saving || loadError) return;
    setSaving(true); setMessage(null);
    try {
      const response = await projectsApi.updateAutomationReportingRuns(projectId, selected.filter((run) => !baselineIds.includes(run.id)).map((run) => run.id), baselineIds.filter((id) => !selectedIds.has(id)));
      setSelected(response.data); setBaselineIds(response.data.map((run) => run.id)); setMessage('Saved. The dashboard will update after the next daily refresh at 00:10 UTC.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to save Test Runs Measurement settings.'); }
    finally { setSaving(false); }
  }

  if (loading) return <div className="flex justify-center py-10"><Spinner /></div>;
  if (loadError) return <div role="alert" className="flex flex-col gap-3 rounded-md bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]">{message}<Button variant="outline" onClick={() => void load()}>Retry</Button></div>;
  return <div className="space-y-6">
    <div className="rounded-[var(--rounded-md)] border border-[var(--hairline-soft)] bg-[var(--canvas-soft)] p-4 text-sm text-[var(--body)]">
      Select up to 50 automated test runs. Every day at 00:10 UTC, the dashboard aggregates the latest 30 clean completed results per selected run from the last three months. Failed and error results are combined; skipped and unexecuted tests are excluded.
    </div>
    {message && <p role={message.startsWith('Saved') ? 'status' : 'alert'} className={message.startsWith('Saved') ? 'text-sm text-[var(--body)]' : 'rounded-md bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]'}>{message}</p>}
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h3 className="text-[var(--title-sm)] font-medium text-[var(--ink)]">Selected runs ({selected.length}/50)</h3>{canWrite && <Button variant="cta" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save selection'}</Button>}</div>
      {selected.length === 0 ? <p className="rounded-[var(--rounded-md)] border border-dashed border-[var(--hairline)] p-4 text-sm text-[var(--muted)]">No test runs selected.</p> : <div className="space-y-2">{selected.map((run) => <div key={run.id} className="flex items-center justify-between rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2"><div><p className="text-sm font-medium text-[var(--ink)]">{run.name}</p><p className="text-xs text-[var(--muted)]">{run.branch ?? 'No branch'} · {run.status.replace('_', ' ')}</p></div>{canWrite && <Button variant="outline" size="sm" disabled={saving} onClick={() => remove(run.id)}>Remove</Button>}</div>)}</div>}
    </section>
    <section>
      <h3 className="mb-3 text-[var(--title-sm)] font-medium text-[var(--ink)]">Automated test runs</h3>
      <form className="mb-3 flex gap-2" onSubmit={search}><input aria-label="Search automated test runs" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search automated test runs" className="h-9 flex-1 rounded-md border border-[var(--hairline)] bg-[var(--surface-card)] px-3 text-sm text-[var(--ink)]" /><Button type="submit" variant="outline" disabled={saving}>Search</Button></form>
      {candidates.length === 0 ? <p className="text-sm text-[var(--muted)]">No automated test runs found.</p> : <div className="space-y-2">{candidates.map((run) => <div key={run.id} className="flex items-center justify-between rounded-[var(--rounded-md)] border border-[var(--hairline)] px-3 py-2"><div><p className="text-sm font-medium text-[var(--ink)]">{run.name}</p><p className="text-xs text-[var(--muted)]">{run.branch ?? 'No branch'} · {run.status.replace('_', ' ')}</p></div>{canWrite && <Button size="sm" variant="outline" disabled={saving || selectedIds.has(run.id) || selected.length >= 50} onClick={() => add(run)}>{selectedIds.has(run.id) ? 'Selected' : 'Select'}</Button>}</div>)}</div>}
    </section>
  </div>;
}
